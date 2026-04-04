import { buildSystemSnapshot } from '../../control/state/system-snapshot.js'
import { executeOperatorCommand, type OperatorCommandResult } from '../../tui/commands.js'
import { handleChatCommand, inferChatOperatorCommand, type TuiChatMessage } from '../../tui/chat.js'
import { executeFocusCommand, isFocusCommandInput, type FocusKey } from '../../tui/focus.js'
import { createTerminalCommandReader } from '../../tui/input.js'
import { renderControlPlaneScreen } from '../../tui/render.js'
import { isHighRiskOperatorCommand, isOperatorCommandInput } from '../../tui/commands.js'

type TuiCliOptions = {
  json?: boolean
  once?: boolean
  watch?: boolean
  intervalMs?: number
}

type TuiCliDeps = {
  write?: (text: string) => void
  sleep?: (ms: number) => Promise<void>
  readCommand?: () => Promise<string | null>
  maxIterations?: number
  now?: () => number
}

export const PENDING_ACTION_TTL_MS = 60_000
type PendingAction = {
  command: string
  source: 'chat' | 'command'
  createdAt: number
}

function getIntervalMs(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 2_000
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function tuiCli(opts: TuiCliOptions, deps: TuiCliDeps = {}): Promise<void> {
  const snapshot = await buildSystemSnapshot()

  if (opts.json) {
    console.log(JSON.stringify(snapshot, null, 2))
    return
  }

  if (!opts.watch) {
    console.log(renderControlPlaneScreen(snapshot))
    return
  }

  const write = deps.write ?? ((text: string) => process.stdout.write(text))
  const sleep = deps.sleep ?? sleepMs
  const intervalMs = getIntervalMs(opts.intervalMs)
  const now = deps.now ?? Date.now
  const terminalReader = deps.readCommand ? null : createTerminalCommandReader()
  const readCommand = deps.readCommand ?? terminalReader?.readCommand

  let iteration = 0
  let currentSnapshot = snapshot
  let lastCommand: OperatorCommandResult | null = null
  let commandHistory: string[] = []
  let chatMessages: TuiChatMessage[] = []
  let focusKey: FocusKey | null = null
  let pendingAction = null as PendingAction | null

  function queuePendingAction(command: string, source: 'chat' | 'command'): void {
    pendingAction = {
      command,
      source,
      createdAt: now(),
    }
  }

  try {
    while (true) {
      const activePending = pendingAction
      if (activePending && now() - activePending.createdAt >= PENDING_ACTION_TTL_MS) {
        lastCommand = { ok: false, summary: `expired ${activePending.command}` }
        if (activePending.source === 'chat') {
          chatMessages = [
            ...chatMessages,
            { role: 'assistant' as const, content: `[expired] ${activePending.command}` },
          ].slice(-8)
        }
        pendingAction = null
      }

      write('\u001Bc')
      console.log(renderControlPlaneScreen(currentSnapshot, { lastCommand, commandHistory, chatMessages, focusKey, pendingAction }))
      iteration += 1

      if (deps.maxIterations !== undefined && iteration >= deps.maxIterations) {
        break
      }

      if (readCommand) {
        const input = await readCommand()
        if (typeof input === 'string' && input.trim().length > 0) {
          const normalized = input.trim().toLowerCase()
          if (normalized === 'q' || normalized === 'quit' || normalized === 'exit') {
            break
          }
          const pending = pendingAction
          if (pending) {
            if (normalized === 'confirm' || normalized === 'yes' || normalized === 'y') {
              if (isFocusCommandInput(pending.command)) {
                const result = executeFocusCommand(pending.command, currentSnapshot, focusKey)
                lastCommand = { ok: result.ok, summary: result.summary }
                if (result.ok) {
                  focusKey = result.focusKey
                  commandHistory = [pending.command, ...commandHistory].slice(0, 5)
                }
              } else {
                lastCommand = await executeOperatorCommand(pending.command, { snapshot: currentSnapshot, focusKey })
                commandHistory = [pending.command, ...commandHistory].slice(0, 5)
              }
              chatMessages = [
                ...chatMessages,
                { role: 'assistant' as const, content: `[executed] ${pending.command}` },
              ].slice(-8)
              pendingAction = null
              currentSnapshot = await buildSystemSnapshot()
              continue
            }
            if (normalized === 'cancel' || normalized === 'no' || normalized === 'n') {
              chatMessages = [
                ...chatMessages,
                { role: 'assistant' as const, content: `[cancelled] ${pending.command}` },
              ].slice(-8)
              lastCommand = { ok: false, summary: `cancelled ${pending.command}` }
              pendingAction = null
              currentSnapshot = await buildSystemSnapshot()
              continue
            }
            chatMessages = [
              ...chatMessages,
              { role: 'assistant' as const, content: `[pending] ${pending.command} (type confirm or cancel)` },
            ].slice(-8)
            currentSnapshot = await buildSystemSnapshot()
            continue
          }
          if (isFocusCommandInput(input)) {
            const result = executeFocusCommand(input, currentSnapshot, focusKey)
            lastCommand = { ok: result.ok, summary: result.summary }
            if (result.ok) {
              focusKey = result.focusKey
              commandHistory = [input.trim(), ...commandHistory].slice(0, 5)
            }
          } else if (isOperatorCommandInput(input)) {
            if (isHighRiskOperatorCommand(input)) {
              queuePendingAction(input.trim(), 'command')
              lastCommand = { ok: true, summary: `queued ${input.trim()} (confirm/cancel)` }
            } else {
              lastCommand = await executeOperatorCommand(input, { snapshot: currentSnapshot, focusKey })
              commandHistory = [input.trim(), ...commandHistory].slice(0, 5)
            }
          } else {
            const inferred = inferChatOperatorCommand(input)
            if (inferred) {
              if (isHighRiskOperatorCommand(inferred)) {
                queuePendingAction(inferred, 'chat')
                chatMessages = [
                  ...chatMessages,
                  { role: 'user' as const, content: input.trim() },
                  { role: 'assistant' as const, content: `[pending] ${inferred} (type confirm or cancel)` },
                ].slice(-8)
                currentSnapshot = await buildSystemSnapshot()
                continue
              }
              if (isFocusCommandInput(inferred)) {
                const result = executeFocusCommand(inferred, currentSnapshot, focusKey)
                lastCommand = { ok: result.ok, summary: result.summary }
                if (result.ok) {
                  focusKey = result.focusKey
                  commandHistory = [inferred, ...commandHistory].slice(0, 5)
                }
              } else {
                lastCommand = await executeOperatorCommand(inferred, { snapshot: currentSnapshot, focusKey })
                commandHistory = [inferred, ...commandHistory].slice(0, 5)
              }
              chatMessages = [
                ...chatMessages,
                { role: 'user' as const, content: input.trim() },
                { role: 'assistant' as const, content: `[executed] ${inferred}` },
              ].slice(-8)
            } else {
              chatMessages = [...chatMessages, { role: 'user' as const, content: input.trim() }].slice(-8)
              const reply = await handleChatCommand(input, currentSnapshot, { focusKey })
              chatMessages = [...chatMessages, reply].slice(-8)
            }
          }
          currentSnapshot = await buildSystemSnapshot()
          continue
        }
      }

      await sleep(intervalMs)
      currentSnapshot = await buildSystemSnapshot()
    }
  } finally {
    terminalReader?.dispose()
  }
}
