import {
  setAgentControlAction,
  setMorningBriefingAction,
  setNotificationLevelAction,
  setQuietHoursAction,
} from '../control/actions/admin.js'
import { blacklistFocusedCandidateAction, deployFocusedCandidateAction, recordFocusedCandidateDecisionAction } from '../control/actions/candidates.js'
import type { SystemSnapshot } from '../control/state/system-snapshot.js'
import type { FocusKey } from './focus.js'

type OperatorTarget = 'screener' | 'manager' | 'all'
type NotificationLevel = 'action' | 'warning' | 'info' | 'silent'

export interface OperatorCommandResult {
  ok: boolean
  summary: string
}

export interface OperatorCommandContext {
  snapshot?: SystemSnapshot
  focusKey?: FocusKey | null
}

const HELP_LINES = [
  'focus next|prev',
  'focus base|crosschain|copycat N',
  'approve focus',
  'reject focus',
  'defer focus',
  'deploy focus',
  'blacklist focus',
  'pause screener|manager|all',
  'resume screener|manager|all',
  'run screener|manager|all',
  'stop screener|manager|all',
  'schedule start|stop screener|manager|all HH:MM',
  'interval screener|manager|all MINUTES',
  'quietnotif action|warning|info|silent',
  'quiethours off | HH:MM HH:MM',
  'briefing off | HH:MM',
]

function helpText(prefix?: string): string {
  const body = HELP_LINES.join('\n')
  return prefix ? `${prefix}\n${body}` : body
}

function isTarget(value: string | undefined): value is OperatorTarget {
  return value === 'screener' || value === 'manager' || value === 'all'
}

function isTime(value: string | undefined): value is string {
  return typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value)
}

function isNotificationLevel(value: string | undefined): value is NotificationLevel {
  return value === 'action' || value === 'warning' || value === 'info' || value === 'silent'
}

export function listOperatorCommands(): string[] {
  return [...HELP_LINES]
}

export function isOperatorCommandInput(input: string): boolean {
  const verb = input.trim().split(/\s+/)[0]?.toLowerCase()
  return ['help', 'approve', 'reject', 'defer', 'deploy', 'blacklist', 'pause', 'resume', 'run', 'stop', 'schedule', 'interval', 'quietnotif', 'quiethours', 'briefing'].includes(verb ?? '')
}

export function isHighRiskOperatorCommand(input: string): boolean {
  const normalized = input.trim().toLowerCase()
  return normalized === 'deploy focus' || normalized === 'blacklist focus'
}

export async function executeOperatorCommand(input: string, context: OperatorCommandContext = {}): Promise<OperatorCommandResult> {
  const parts = input.trim().split(/\s+/).filter(Boolean)
  const verb = (parts[0] ?? '').toLowerCase()

  if (verb === '' || verb === 'help') {
    return { ok: true, summary: helpText() }
  }

  if (verb === 'deploy' && parts[1]?.toLowerCase() === 'focus') {
    if (!context.snapshot || !context.focusKey) {
      return { ok: false, summary: 'deploy focus requires an active focused candidate' }
    }
    return deployFocusedCandidateAction(context.snapshot, context.focusKey)
  }

  if (verb === 'blacklist' && parts[1]?.toLowerCase() === 'focus') {
    if (!context.snapshot || !context.focusKey) {
      return { ok: false, summary: 'blacklist focus requires an active focused candidate' }
    }
    return blacklistFocusedCandidateAction(context.snapshot, context.focusKey)
  }

  if ((verb === 'approve' || verb === 'reject' || verb === 'defer') && parts[1]?.toLowerCase() === 'focus') {
    if (!context.snapshot || !context.focusKey) {
      return { ok: false, summary: `${verb} focus requires an active focused candidate` }
    }
    return recordFocusedCandidateDecisionAction(context.snapshot, context.focusKey, verb)
  }

  if (verb === 'pause' || verb === 'resume' || verb === 'run' || verb === 'stop') {
    const target = parts[1]?.toLowerCase()
    if (!isTarget(target)) {
      return { ok: false, summary: helpText('Invalid target.') }
    }
    await setAgentControlAction({
      target,
      action: verb === 'run' ? 'run_now' : verb,
    })
    return { ok: true, summary: `${verb} ${target}` }
  }

  if (verb === 'schedule') {
    const mode = parts[1]?.toLowerCase()
    const target = parts[2]?.toLowerCase()
    const at = parts[3]
    if ((mode !== 'start' && mode !== 'stop') || !isTarget(target) || !isTime(at)) {
      return { ok: false, summary: helpText('Invalid schedule command.') }
    }
    await setAgentControlAction({
      target,
      action: mode === 'start' ? 'schedule_start' : 'schedule_stop',
      at,
    })
    return { ok: true, summary: `schedule ${mode} ${target} ${at}` }
  }

  if (verb === 'interval') {
    const target = parts[1]?.toLowerCase()
    const intervalMinutes = Number(parts[2] ?? '')
    if (!isTarget(target) || !Number.isFinite(intervalMinutes) || intervalMinutes <= 0) {
      return { ok: false, summary: helpText('Invalid interval command.') }
    }
    await setAgentControlAction({
      target,
      action: 'set_interval',
      intervalMinutes,
    })
    return { ok: true, summary: `interval ${target} ${intervalMinutes}` }
  }

  if (verb === 'quietnotif') {
    const level = parts[1]?.toLowerCase()
    if (!isNotificationLevel(level)) {
      return { ok: false, summary: helpText('Invalid notification level.') }
    }
    await setNotificationLevelAction(level)
    return { ok: true, summary: `quietnotif ${level}` }
  }

  if (verb === 'quiethours') {
    const first = parts[1]?.toLowerCase()
    if (first === 'off') {
      await setQuietHoursAction({ enabled: false })
      return { ok: true, summary: 'quiethours off' }
    }
    const start = parts[1]
    const end = parts[2]
    if (!isTime(start) || !isTime(end)) {
      return { ok: false, summary: helpText('Invalid quiet hours.') }
    }
    await setQuietHoursAction({ enabled: true, start, end })
    return { ok: true, summary: `quiethours ${start} ${end}` }
  }

  if (verb === 'briefing') {
    const value = parts[1]?.toLowerCase()
    if (value === 'off') {
      await setMorningBriefingAction({ enabled: false })
      return { ok: true, summary: 'briefing off' }
    }
    if (!isTime(parts[1])) {
      return { ok: false, summary: helpText('Invalid briefing time.') }
    }
    await setMorningBriefingAction({ enabled: true, time: parts[1] })
    return { ok: true, summary: `briefing ${parts[1]}` }
  }

  return { ok: false, summary: helpText(`Unknown command: ${input}`) }
}
