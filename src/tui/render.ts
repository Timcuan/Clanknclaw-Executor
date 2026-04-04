import chalk from 'chalk'
import type { SystemSnapshot } from '../control/state/system-snapshot.js'
import { truncateAddress } from '../cli/format.js'
import { listOperatorCommands } from './commands.js'
import type { TuiChatMessage } from './chat.js'
import { resolveFocusCandidate, type FocusKey } from './focus.js'

export interface TuiRenderState {
  lastCommand?: {
    ok: boolean
    summary: string
  } | null
  commandHistory?: string[]
  chatMessages?: TuiChatMessage[]
  focusKey?: FocusKey | null
  pendingAction?: {
    command: string
    source: 'chat' | 'command'
    createdAt: number
  } | null
}

function formatTimestamp(value: number | null): string {
  if (value === null) return 'n/a'
  return new Date(value).toLocaleString('en-US', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatRelayStatus(status: SystemSnapshot['relay']['runtime']['status']): string {
  switch (status) {
    case 'healthy':
      return chalk.green(status)
    case 'stale':
      return chalk.yellow(status)
    case 'failed':
      return chalk.red(status)
    case 'disabled':
      return chalk.gray(status)
    default:
      return chalk.cyan(status)
  }
}

function formatSourceStatus(status: SystemSnapshot['sources'][keyof SystemSnapshot['sources']]['status']): string {
  switch (status) {
    case 'healthy':
      return chalk.green(status)
    case 'degraded':
      return chalk.yellow(status)
    case 'cooldown':
      return chalk.magenta(status)
    default:
      return chalk.gray(status)
  }
}

function formatBooleanFlag(value: boolean): string {
  return value ? 'yes' : 'no'
}

function section(title: string, rows: string[]): string {
  return [chalk.bold(title), ...rows].join('\n')
}

function padLines(lines: string[], width: number): string[] {
  return lines.map((line) => line.padEnd(width))
}

function joinColumns(left: string[], right: string[], width = 58): string[] {
  const max = Math.max(left.length, right.length)
  const leftPadded = padLines([...left, ...Array.from({ length: max - left.length }, () => '')], width)
  const rightFilled = [...right, ...Array.from({ length: max - right.length }, () => '')]
  return leftPadded.map((line, index) => `${line}  ${rightFilled[index] ?? ''}`.trimEnd())
}

export function renderControlPlaneScreen(snapshot: SystemSnapshot, uiState: TuiRenderState = {}): string {
  const screener = snapshot.agentControl.agents.screener
  const manager = snapshot.agentControl.agents.manager
  const sourceRows = Object.values(snapshot.sources).map((entry) => {
    const suffix = entry.lastError ? ` (${entry.lastError})` : ''
    return `  ${entry.source.padEnd(13)} ${formatSourceStatus(entry.status)}${suffix}`
  })
  const eventRows = snapshot.eventFeed.length === 0
    ? ['  no recent events']
    : snapshot.eventFeed.map((event) => `  [${event.kind}] ${event.title} — ${event.detail}`)
  const commandRows = listOperatorCommands().slice(0, 7).map((command) => `  ${command}`)
  const feedbackRows = uiState.lastCommand
    ? [
        `  ${uiState.lastCommand.ok ? 'ok' : 'error'}: ${uiState.lastCommand.summary}`,
        ...((uiState.commandHistory ?? []).map((entry) => `  recent: ${entry}`)),
      ]
    : ['  no command executed']
  const pendingRows = uiState.pendingAction
    ? [
        `  command          ${uiState.pendingAction.command}`,
        `  source           ${uiState.pendingAction.source}`,
        `  queued at        ${formatTimestamp(uiState.pendingAction.createdAt)}`,
        '  confirm          type confirm / yes',
        '  cancel           type cancel / no',
      ]
    : ['  none']
  const statusRows = [
    '  watch mode        live refresh enabled',
    '  input             type commands or q to exit',
  ]
  const chatRows = (uiState.chatMessages ?? []).slice(-4).map((message) =>
    `  ${message.role === 'user' ? 'you' : 'ai '} : ${message.content}`,
  )
  const discoveryRows = [
    `  factories         ${snapshot.discovery.base.factories.join(', ') || 'none'}`,
    `  new_pair          ${snapshot.discovery.base.laneSummary.newPair}`,
    `  volume_burst      ${snapshot.discovery.base.laneSummary.volumeBurst}`,
    `  smart_wallet_in   ${snapshot.discovery.base.laneSummary.smartWalletIn}`,
    `  x_tagged          ${snapshot.discovery.base.laneSummary.xTagged}`,
    `  base top          ${snapshot.discovery.base.topSymbols.join(', ') || 'none'}`,
    `  crosschain top    ${snapshot.discovery.crosschain.topSymbols.join(', ') || 'none'}`,
    `  copycat top       ${snapshot.discovery.copycat.topSymbols.join(', ') || 'none'}`,
  ]
  const focusCandidate = resolveFocusCandidate(snapshot, uiState.focusKey)
  const focusDecision = focusCandidate
    ? snapshot.recentDecisions.find((decision) => decision.focusKey === focusCandidate.key || (decision.symbol === focusCandidate.symbol && decision.chain === focusCandidate.chain))
    : null
  const focusRows = focusCandidate === null
    ? ['  no candidate focus']
    : [
        `  key               ${focusCandidate.key}`,
        `  symbol            ${focusCandidate.symbol}`,
        `  chain             ${focusCandidate.chain}`,
        `  address           ${focusCandidate.address}`,
        `  source            ${focusCandidate.source}`,
        `  verdict           ${focusCandidate.verdict}`,
        `  deployable        ${formatBooleanFlag(focusCandidate.deployable)}`,
        `  score             ${focusCandidate.score}`,
        `  urgency           ${focusCandidate.urgency}`,
        `  context           ${focusCandidate.context}`,
        `  last decision     ${focusDecision ? `${focusDecision.decision} @ ${formatTimestamp(focusDecision.createdAt)}` : 'none'}`,
        ...(focusCandidate.description
          ? [`  description       ${focusCandidate.description}`]
          : []),
        ...(focusCandidate.imageUrl
          ? [`  image_url         ${focusCandidate.imageUrl}`]
          : []),
        ...(focusCandidate.rationale
          ? [`  rationale         ${focusCandidate.rationale}`]
          : []),
      ]

  const leftPane = [
    section('DISCOVERY', discoveryRows),
    '',
    section('FOCUS', focusRows),
    '',
    section('EVENTS', eventRows),
    '',
    section('COMMANDS', commandRows),
  ]

  const rightPane = [
    section('SYSTEM', [
      `  relay             ${snapshot.relay.enabled ? 'enabled' : 'disabled'} / ${formatRelayStatus(snapshot.relay.runtime.status)}`,
      `  telegram          ${snapshot.telegram.status}`,
      `  relay last ok     ${formatTimestamp(snapshot.relay.runtime.lastSuccessAt)}`,
    ]),
    '',
    section('AGENTS', [
      `  screener          ${screener.enabled ? 'running' : 'paused'} / ${Math.round(screener.intervalMs / 60_000)}m / next ${formatTimestamp(screener.nextRunAt)}`,
      `  manager           ${manager.enabled ? 'running' : 'paused'} / ${Math.round(manager.intervalMs / 60_000)}m / next ${formatTimestamp(manager.nextRunAt)}`,
      `  manager schedule  ${manager.scheduledAction ? `${manager.scheduledAction.action} @ ${formatTimestamp(manager.scheduledAction.at)}` : 'none'}`,
    ]),
    '',
    section('SOURCES', sourceRows),
    '',
    section('WALLET', [
      `  signer            ${truncateAddress(snapshot.wallet.signerWallet)}`,
      `  our_wallet        ${truncateAddress(snapshot.wallet.canonicalWallet)}`,
      `  token admin       ${truncateAddress(snapshot.wallet.tokenAdmin)}`,
      `  fee recipient     ${truncateAddress(snapshot.wallet.feeRecipient)}`,
    ]),
    '',
    section('DEPLOY', [
      `  fee mode          ${snapshot.deployPreferences.deployment.fees.type}`,
      `  quiet hours       ${snapshot.deployPreferences.operations.quietHoursEnabled ? `${snapshot.deployPreferences.operations.quietHoursStart}-${snapshot.deployPreferences.operations.quietHoursEnd}` : 'off'}`,
      `  briefing          ${snapshot.deployPreferences.operations.morningBriefingEnabled ? snapshot.deployPreferences.operations.morningBriefingTime : 'off'}`,
      `  notification level ${snapshot.deployPreferences.operations.notificationLevel}`,
    ]),
    '',
    section('PENDING ACTION', pendingRows),
    '',
    section('FEEDBACK', feedbackRows),
    '',
    section('CHAT', chatRows.length > 0 ? chatRows : ['  no chat yet']),
    '',
    section('STATUS', statusRows),
  ]

  return [
    chalk.bold.cyan('CLANK N CLAW CONTROL PLANE'),
    `updated ${formatTimestamp(snapshot.generatedAt)}`,
    '',
    ...joinColumns(leftPane, rightPane),
  ].join('\n')
}
