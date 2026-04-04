import { runAgent } from '../agent.js'
import type { SystemSnapshot } from '../control/state/system-snapshot.js'
import { resolveFocusCandidate, type FocusKey } from './focus.js'

export interface TuiChatMessage {
  role: 'user' | 'assistant'
  content: string
}

function hasAny(input: string, phrases: string[]): boolean {
  return phrases.some((phrase) => input.includes(phrase))
}

/**
 * Intent mapper for high-confidence operator actions from natural chat text.
 * Only maps explicit, low-ambiguity phrasing to avoid accidental execution.
 */
export function inferChatOperatorCommand(input: string): string | null {
  const normalized = input.trim().toLowerCase()
  if (normalized.length === 0) return null

  if (
    hasAny(normalized, ['next candidate', 'next token', 'focus next', 'next focus'])
  ) {
    return 'focus next'
  }
  if (
    hasAny(normalized, ['previous candidate', 'prev candidate', 'focus prev', 'previous focus', 'prior candidate'])
  ) {
    return 'focus prev'
  }

  const focusRef = hasAny(normalized, ['focus', 'focused', 'selected', 'current candidate', 'this candidate'])
  if (!focusRef) return null

  if (hasAny(normalized, ['approve', 'approved'])) return 'approve focus'
  if (hasAny(normalized, ['reject', 'rejected', 'skip'])) return 'reject focus'
  if (hasAny(normalized, ['defer', 'later', 'hold'])) return 'defer focus'
  if (hasAny(normalized, ['blacklist', 'blocklist', 'block'])) return 'blacklist focus'
  if (hasAny(normalized, ['deploy', 'launch', 'execute deploy'])) return 'deploy focus'

  return null
}

function summarizeSnapshot(snapshot: SystemSnapshot, focusKey?: FocusKey | null): string {
  const focus = resolveFocusCandidate(snapshot, focusKey)
  return [
    '[TUI SNAPSHOT]',
    `relay=${snapshot.relay.runtime.status}`,
    `telegram=${snapshot.telegram.status}`,
    `screener=${snapshot.agentControl.agents.screener.enabled ? 'running' : 'paused'}`,
    `manager=${snapshot.agentControl.agents.manager.enabled ? 'running' : 'paused'}`,
    `quietHours=${snapshot.deployPreferences.operations.quietHoursEnabled ? `${snapshot.deployPreferences.operations.quietHoursStart}-${snapshot.deployPreferences.operations.quietHoursEnd}` : 'off'}`,
    `notificationLevel=${snapshot.deployPreferences.operations.notificationLevel}`,
    `recentEvents=${snapshot.eventFeed.map((event) => event.title).join('; ') || 'none'}`,
    `baseFactories=${snapshot.discovery.base.factories.join(',') || 'none'}`,
    `baseTop=${snapshot.discovery.base.topSymbols.join(',') || 'none'}`,
    `crosschainTop=${snapshot.discovery.crosschain.topSymbols.join(',') || 'none'}`,
    `copycatTop=${snapshot.discovery.copycat.topSymbols.join(',') || 'none'}`,
    `focus=${focus?.key ?? 'none'}`,
    `focusSymbol=${focus?.symbol ?? 'none'}`,
    `focusContext=${focus?.context ?? 'none'}`,
  ].join('\n')
}

export async function handleChatCommand(
  input: string, 
  snapshot: SystemSnapshot, 
  options: { focusKey?: FocusKey | null; runAgent?: typeof runAgent } = {}
): Promise<TuiChatMessage> {
  const agentRunner = options.runAgent || runAgent
  const response = await agentRunner({
    role: 'GENERAL',
    userMessage: `${input}\n\n${summarizeSnapshot(snapshot, options.focusKey)}`,
  })

  return {
    role: 'assistant',
    content: response || '(no response)',
  }
}
