import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createSingleFlight } from './single-flight.js'
import { getConfig } from './config.js'
import { sendMorningBriefing } from './briefing.js'

let agentControlWriteQueue: Promise<void> = Promise.resolve()

function withAgentControlLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = agentControlWriteQueue.then(fn)
  agentControlWriteQueue = result.then(
    () => {},
    () => {},
  )
  return result
}

export type ControlledAgent = 'screener' | 'manager'
export type AgentControlTarget = ControlledAgent | 'all'
export type AgentControlAction =
  | 'start'
  | 'stop'
  | 'pause'
  | 'resume'
  | 'run_now'
  | 'schedule_start'
  | 'schedule_stop'
  | 'set_interval'

interface AgentHandlers {
  screener: () => Promise<string>
  manager: () => Promise<string>
}

interface ScheduledActionState {
  action: 'start' | 'stop'
  at: number
}

interface AgentRuntimeState {
  enabled: boolean
  intervalMs: number
  lastRunAt: number | null
  nextRunAt: number | null
  scheduledAction: ScheduledActionState | null
}

interface AgentPersistedState {
  agents: Record<ControlledAgent, AgentRuntimeState>
}

interface AgentControllerState extends AgentRuntimeState {
  runExclusive: () => Promise<string>
  timer: ReturnType<typeof setTimeout> | null
  scheduledTimer: ReturnType<typeof setTimeout> | null
}

export interface AgentControlStatus {
  initialized: boolean
  agents: Record<ControlledAgent, AgentRuntimeState>
}

interface SetAgentControlInput {
  target: AgentControlTarget
  action: AgentControlAction
  at?: string
  intervalMinutes?: number
}

const DEFAULT_INTERVALS: Record<ControlledAgent, number> = {
  screener: 5 * 60_000,
  manager: 30 * 60_000, // fees accumulate slowly — no need to check every 5 min
}

const DEFAULT_STATE_FILE = 'data/agent-control.json'

let initialized = false
let controllers: Record<ControlledAgent, AgentControllerState> | null = null
let stateFile = DEFAULT_STATE_FILE
let morningBriefingTimer: ReturnType<typeof setTimeout> | null = null
let shuttingDown = false

function defaultRuntimeState(agent: ControlledAgent): AgentRuntimeState {
  return {
    enabled: false,
    intervalMs: DEFAULT_INTERVALS[agent],
    lastRunAt: null,
    nextRunAt: null,
    scheduledAction: null,
  }
}

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

async function readPersistedState(file: string): Promise<AgentPersistedState> {
  try {
    await ensureDataDir()
    const raw = await readFile(file, 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    if (
      parsed &&
      typeof parsed === 'object' &&
      'agents' in parsed &&
      parsed.agents &&
      typeof parsed.agents === 'object'
    ) {
      const agents = parsed.agents as Partial<Record<ControlledAgent, Partial<AgentRuntimeState>>>
      return {
        agents: {
          screener: { ...defaultRuntimeState('screener'), ...agents.screener },
          manager: { ...defaultRuntimeState('manager'), ...agents.manager },
        },
      }
    }
  } catch {
    // fall through to defaults
  }

  return {
    agents: {
      screener: defaultRuntimeState('screener'),
      manager: defaultRuntimeState('manager'),
    },
  }
}

async function writePersistedState(): Promise<void> {
  if (!controllers) return
  await ensureDataDir()
  const payload: AgentPersistedState = {
    agents: {
      screener: toPublicState(controllers.screener),
      manager: toPublicState(controllers.manager),
    },
  }
  return withAgentControlLock(async () => {
    const tmp = `${stateFile}.tmp`
    await writeFile(tmp, JSON.stringify(payload, null, 2))
    await rename(tmp, stateFile)
  })
}

function parseClockTime(value: string): { hours: number; minutes: number } {
  const match = value.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) throw new Error(`Invalid HH:MM time: ${value}`)
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) throw new Error(`Invalid HH:MM time: ${value}`)
  return { hours, minutes }
}

function isWithinQuietHours(now: Date, start: string, end: string): boolean {
  const startTime = parseClockTime(start)
  const endTime = parseClockTime(end)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const startMinutes = startTime.hours * 60 + startTime.minutes
  const endMinutes = endTime.hours * 60 + endTime.minutes
  if (startMinutes === endMinutes) return false
  if (startMinutes < endMinutes) {
    return nowMinutes >= startMinutes && nowMinutes < endMinutes
  }
  return nowMinutes >= startMinutes || nowMinutes < endMinutes
}

function nextQuietHoursEnd(now: Date, start: string, end: string): number {
  const endTime = parseClockTime(end)
  const candidate = new Date(now)
  candidate.setHours(endTime.hours, endTime.minutes, 0, 0)
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 1)
  }
  return candidate.getTime()
}

function requireControllers(): Record<ControlledAgent, AgentControllerState> {
  if (!controllers) throw new Error('Agent control not initialized')
  return controllers
}

function toPublicState(state: AgentControllerState): AgentRuntimeState {
  return {
    enabled: state.enabled,
    intervalMs: state.intervalMs,
    lastRunAt: state.lastRunAt,
    nextRunAt: state.nextRunAt,
    scheduledAction: state.scheduledAction,
  }
}

function clearRunTimer(state: AgentControllerState): void {
  if (state.timer) clearTimeout(state.timer)
  state.timer = null
  state.nextRunAt = null
}

function clearScheduledAction(state: AgentControllerState): void {
  if (state.scheduledTimer) clearTimeout(state.scheduledTimer)
  state.scheduledTimer = null
  state.scheduledAction = null
}

async function scheduleNextRun(agent: ControlledAgent, delayMs: number): Promise<void> {
  const state = requireControllers()[agent]
  if (!state.enabled || shuttingDown) {
    state.nextRunAt = null
    await writePersistedState()
    return
  }
  const config = await getConfig()
  if (state.timer) clearTimeout(state.timer)
  let nextRunAt = Date.now() + delayMs
  if (config.operations.quietHoursEnabled) {
    const nextRunDate = new Date(nextRunAt)
    if (
      isWithinQuietHours(
        nextRunDate,
        config.operations.quietHoursStart,
        config.operations.quietHoursEnd,
      )
    ) {
      nextRunAt = nextQuietHoursEnd(
        nextRunDate,
        config.operations.quietHoursStart,
        config.operations.quietHoursEnd,
      )
    }
  }
  state.nextRunAt = nextRunAt
  state.timer = setTimeout(async () => {
    if (shuttingDown) {
      state.nextRunAt = null
      return
    }
    state.nextRunAt = null
    await executeNow(agent)
    if (state.enabled && !shuttingDown) await scheduleNextRun(agent, state.intervalMs)
  }, Math.max(0, nextRunAt - Date.now()))
  await writePersistedState()
}

async function executeNow(agent: ControlledAgent): Promise<string> {
  const state = requireControllers()[agent]
  const result = await state.runExclusive()
  state.lastRunAt = Date.now()
  await writePersistedState()
  return result
}

function parseScheduledAt(input: string): number {
  const hhmm = input.match(/^(\d{1,2}):(\d{2})$/)
  if (hhmm) {
    const hours = Number(hhmm[1])
    const minutes = Number(hhmm[2])
    if (hours > 23 || minutes > 59) throw new Error(`Invalid time: ${input}`)
    const now = new Date()
    const scheduled = new Date(now)
    scheduled.setHours(hours, minutes, 0, 0)
    if (scheduled.getTime() <= now.getTime()) {
      scheduled.setDate(scheduled.getDate() + 1)
    }
    return scheduled.getTime()
  }

  const parsed = Date.parse(input)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid schedule time: ${input}`)
  }
  return parsed
}

function targetAgents(target: AgentControlTarget): ControlledAgent[] {
  return target === 'all' ? ['screener', 'manager'] : [target]
}

async function startAgent(agent: ControlledAgent, runImmediately: boolean): Promise<void> {
  const state = requireControllers()[agent]
  state.enabled = true
  clearRunTimer(state)
  if (runImmediately) {
    state.nextRunAt = Date.now() + state.intervalMs
    await writePersistedState()
    void executeNow(agent).finally(() => {
      if (state.enabled) void scheduleNextRun(agent, state.intervalMs)
    })
    return
  }
  await scheduleNextRun(agent, state.intervalMs)
}

async function pauseAgent(agent: ControlledAgent): Promise<void> {
  const state = requireControllers()[agent]
  state.enabled = false
  clearRunTimer(state)
  await writePersistedState()
}

async function stopAgent(agent: ControlledAgent): Promise<void> {
  const state = requireControllers()[agent]
  await pauseAgent(agent)
  clearScheduledAction(state)
  await writePersistedState()
}

async function scheduleAction(agent: ControlledAgent, action: 'start' | 'stop', at: number): Promise<void> {
  const state = requireControllers()[agent]
  clearScheduledAction(state)
  state.scheduledAction = { action, at }
  const delayMs = Math.max(0, at - Date.now())
  state.scheduledTimer = setTimeout(async () => {
    state.scheduledAction = null
    state.scheduledTimer = null
    if (action === 'start') await startAgent(agent, true)
    else await stopAgent(agent)
  }, delayMs)
  await writePersistedState()
}

async function setIntervalMinutes(agent: ControlledAgent, intervalMinutes: number): Promise<void> {
  if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) {
    throw new Error(`Invalid intervalMinutes: ${intervalMinutes}`)
  }
  const state = requireControllers()[agent]
  state.intervalMs = Math.round(intervalMinutes * 60_000)
  if (state.enabled) {
    await scheduleNextRun(agent, state.intervalMs)
    return
  }
  await writePersistedState()
}

async function restoreFromPersistedState(persisted: AgentPersistedState): Promise<void> {
  const current = requireControllers()
  for (const agent of ['screener', 'manager'] as const) {
    const state = current[agent]
    const saved = persisted.agents[agent]
    state.enabled = saved.enabled
    state.intervalMs = saved.intervalMs
    state.lastRunAt = saved.lastRunAt
    state.nextRunAt = null
    state.scheduledAction = null
    clearRunTimer(state)
    clearScheduledAction(state)

    if (saved.enabled) {
      await scheduleNextRun(agent, saved.intervalMs)
    }
    if (saved.scheduledAction) {
      await scheduleAction(agent, saved.scheduledAction.action, saved.scheduledAction.at)
    }
  }
}

async function scheduleMorningBriefing(): Promise<void> {
  if (morningBriefingTimer) clearTimeout(morningBriefingTimer)
  morningBriefingTimer = null

  const config = await getConfig()
  if (!config.operations.morningBriefingEnabled) return

  const { hours, minutes } = parseClockTime(config.operations.morningBriefingTime)
  const now = new Date()
  const scheduled = new Date(now)
  scheduled.setHours(hours, minutes, 0, 0)
  if (scheduled.getTime() <= now.getTime()) {
    scheduled.setDate(scheduled.getDate() + 1)
  }
  morningBriefingTimer = setTimeout(async () => {
    await sendMorningBriefing()
    await scheduleMorningBriefing()
  }, scheduled.getTime() - now.getTime())
}

export async function refreshOperationalAutomation(): Promise<void> {
  const current = controllers
  if (current) {
    for (const agent of ['screener', 'manager'] as const) {
      const state = current[agent]
      if (state.enabled) {
        await scheduleNextRun(agent, state.intervalMs)
      }
    }
  }
  await scheduleMorningBriefing()
}

export async function shutdownAgentControl(): Promise<void> {
  shuttingDown = true
  if (morningBriefingTimer) {
    clearTimeout(morningBriefingTimer)
    morningBriefingTimer = null
  }
  if (controllers) {
    for (const agent of ['screener', 'manager'] as const) {
      const state = controllers[agent]
      clearRunTimer(state)
      clearScheduledAction(state)
    }
  }
}

export async function initializeAgentControl(
  handlers: AgentHandlers,
  file = DEFAULT_STATE_FILE,
): Promise<AgentControlStatus> {
  shuttingDown = false
  stateFile = file
  controllers = {
    screener: {
      ...defaultRuntimeState('screener'),
      runExclusive: (() => { const sf = createSingleFlight<string>(); return () => sf(handlers.screener) })(),
      timer: null,
      scheduledTimer: null,
    },
    manager: {
      ...defaultRuntimeState('manager'),
      runExclusive: (() => { const sf = createSingleFlight<string>(); return () => sf(handlers.manager) })(),
      timer: null,
      scheduledTimer: null,
    },
  }
  initialized = true
  const persisted = await readPersistedState(file)
  await restoreFromPersistedState(persisted)
  await writePersistedState()
  await scheduleMorningBriefing()
  return getAgentControlStatus()
}

export async function loadPersistedAgentControlStatus(
  file = DEFAULT_STATE_FILE,
): Promise<AgentControlStatus> {
  const persisted = await readPersistedState(file)
  return {
    initialized,
    agents: persisted.agents,
  }
}

export function getAgentControlStatus(): AgentControlStatus {
  if (!controllers) {
    return {
      initialized,
      agents: {
        screener: defaultRuntimeState('screener'),
        manager: defaultRuntimeState('manager'),
      },
    }
  }

  return {
    initialized,
    agents: {
      screener: toPublicState(controllers.screener),
      manager: toPublicState(controllers.manager),
    },
  }
}

export async function setAgentControl(input: SetAgentControlInput): Promise<Record<string, unknown>> {
  const agents = targetAgents(input.target)

  switch (input.action) {
    case 'start':
      for (const agent of agents) await startAgent(agent, true)
      break
    case 'resume':
      for (const agent of agents) await startAgent(agent, false)
      break
    case 'pause':
      for (const agent of agents) await pauseAgent(agent)
      break
    case 'stop':
      for (const agent of agents) await stopAgent(agent)
      break
    case 'run_now':
      await Promise.all(agents.map((agent) => executeNow(agent)))
      break
    case 'set_interval': {
      if (input.intervalMinutes === undefined) throw new Error('set_interval requires intervalMinutes')
      for (const agent of agents) await setIntervalMinutes(agent, input.intervalMinutes)
      return {
        target: input.target,
        action: input.action,
        appliedAt: Date.now(),
        intervalMinutes: input.intervalMinutes,
        status: getAgentControlStatus(),
      }
    }
    case 'schedule_start':
    case 'schedule_stop': {
      if (!input.at) throw new Error(`${input.action} requires at`)
      const parsedAt = parseScheduledAt(input.at)
      const action = input.action === 'schedule_start' ? 'start' : 'stop'
      for (const agent of agents) await scheduleAction(agent, action, parsedAt)
      return {
        target: input.target,
        action: input.action,
        appliedAt: Date.now(),
        scheduledFor: new Date(parsedAt).toISOString(),
      }
    }
    default:
      throw new Error(`Unsupported action: ${String(input.action)}`)
  }

  return {
    target: input.target,
    action: input.action,
    appliedAt: Date.now(),
    status: getAgentControlStatus(),
  }
}
