import type { RuntimeHealthSnapshot } from './runtime-health.js'
import type { SourceHealthSnapshot, SourceStatus } from './source-health.js'
import type { DeployedToken } from './types.js'

const LINE = '┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈'

export function renderCard(title: string, lines: string[]): string {
  return [`✦ <b>${title.toUpperCase()}</b>`, LINE, ...lines].join('\n')
}

export function renderKeyValue(label: string, value: string): string {
  return `▸ <b>${label}</b>: ${value}`
}

export function renderMetricRows(rows: Array<[string, string]>): string {
  return rows.map(([label, value]) => renderKeyValue(label, value)).join('\n')
}

export function renderStatusBadge(enabled: boolean): string {
  return enabled ? '🟢 running' : '⏸ paused'
}

export function renderList(items: string[], ordered = false): string {
  return items
    .map((item, index) => (ordered ? `<b>${index + 1}.</b> ${item}` : `▸ ${item}`))
    .join('\n')
}

export function renderSection(title: string, body: string): string {
  return `✦ <b>${title.toUpperCase()}</b>\n${body}`
}

function sourceLabel(key: string): string {
  return key.toUpperCase()
}

function sourceStatusIcon(status: SourceStatus): string {
  if (status === 'healthy') return '🟢'
  if (status === 'degraded') return '🟡'
  if (status === 'cooldown') return '🟠'
  return '⚪'
}

export function escapeHtml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function sanitizeNarrative(text: string): string {
  const clean = text
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/[_~]/g, '')
    .replace(/\|\s*[-:]+\s*\|/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !line.startsWith('|') && !line.endsWith('|'))
    .join('\n')
    .replace(/\s+/g, ' ')
    .trim()

  return escapeHtml(clean)
}

function truncateLine(text: string, max = 120): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function formatRetryTime(timestamp: number | null): string {
  if (timestamp === null) return 'n/a'
  return new Date(timestamp).toLocaleTimeString('en-GB', { hour12: false })
}

function compactSourceError(error: string | null): string | null {
  if (!error) return null
  const normalized = sanitizeNarrative(error)
  if (normalized.length === 0) return null
  if (normalized === 'cooldown active') return null
  return truncateLine(normalized, 80)
}

export function renderSourceHealthLines(snapshot: SourceHealthSnapshot): string[] {
  return Object.values(snapshot).map((entry) => {
    const successAgo = entry.lastSuccessAt ? ` (seen ${timeAgoFrom(entry.lastSuccessAt)} ago)` : ''
    let text = `${sourceStatusIcon(entry.status)} <b>${sourceLabel(entry.source)}</b> → <code>${entry.status}</code><i>${successAgo}</i>`
    if (entry.status !== 'healthy' && entry.status !== 'idle') {
      const retry = formatRetryTime(entry.nextRetryAt)
      if (retry !== 'n/a') text += `\n   ↳ retry: <code>${retry}</code>`
      const error = compactSourceError(entry.lastError)
      if (error) text += `\n   ↳ error: <i>${error}</i>`
    }
    return text
  })
}

export function renderSourceHealthCard(snapshot: SourceHealthSnapshot): string {
  return renderCard('🛰 Source Health', renderSourceHealthLines(snapshot))
}

export function renderScreenerStartCard(args: { 
  totalSources: number; 
  healthySources: number;
  relayStatus: string;
}): string {
  const healthRatio = `${args.healthySources}/${args.totalSources}`
  return renderCard('🔍 SCREENER START', [
    renderKeyValue('Sources', `<b>${healthRatio} healthy</b>`),
    renderKeyValue('Relay', `<code>${args.relayStatus}</code>`),
    '',
    '<i>Initializing multi-chain discovery loop...</i>'
  ])
}

export function renderScreenerCandidatesCard(candidates: Array<{
  symbol: string;
  chain: string;
  score: number;
  verdict: string;
  reason?: string;
}>): string {
  if (candidates.length === 0) {
    return renderCard('📋 SCREENER CANDIDATES', ['No candidates passed initial filters.'])
  }

  const lines = candidates.slice(0, 5).map((c, i) => {
    const icon = chainIcon(c.chain)
    const scoreStr = c.score.toFixed(1)
    const verdictStr = c.verdict === 'deploy' ? '🚀' : c.verdict === 'skip' ? '⏭️' : '👀'
    let line = `<b>${i+1}. $${c.symbol}</b> ${icon} │ score: <b>${scoreStr}</b> │ ${verdictStr}`
    if (c.reason) line += `\n   ↳ <i>${truncateLine(sanitizeNarrative(c.reason), 80)}</i>`
    return line
  })

  return renderCard('📋 SCREENER CANDIDATES', lines)
}

export function renderBaseFlowLines(tokens: Array<{
  symbol: string
  launchStyle?: string | undefined
  baseFitScore?: number | undefined
  freshnessScore?: number | undefined
  narrativeCluster?: string | undefined
}>): string[] {
  if (tokens.length === 0) {
    return ['No strong Base-native opportunities right now.']
  }

  return tokens.slice(0, 3).map((token, index) => {
    const parts = [
      `<b>${index + 1}. $${token.symbol}</b>`,
      `fit: <b>${token.baseFitScore ?? 0}</b>`,
      `fresh: <b>${token.freshnessScore ?? 0}</b>`,
    ]
    if (token.launchStyle) parts.push(`<i>${escapeHtml(token.launchStyle)}</i>`)
    if (token.narrativeCluster) parts.push(`<i>${escapeHtml(truncateLine(token.narrativeCluster, 28))}</i>`)
    return parts.join(' │ ')
  })
}

type BaseFlowCardToken = Array<{
  symbol: string
  launchStyle?: string | undefined
  baseFitScore?: number | undefined
  freshnessScore?: number | undefined
  baseFactory?: string | undefined
  hasVolumeBurst?: boolean | undefined
  smartWalletIn?: boolean | undefined
  xSignalSource?: string | undefined
  narrativeCluster?: string | undefined
}>

type BaseFlowCardInput =
  | BaseFlowCardToken
  | {
      candidates?: BaseFlowCardToken
      laneSummary?: {
        newPair?: number
        volumeBurst?: number
        smartWalletIn?: number
        xTagged?: number
      } | undefined
      factories?: string[] | undefined
    }

function normalizeBaseFlowTokens(input: BaseFlowCardInput): BaseFlowCardToken {
  return Array.isArray(input) ? input : (input.candidates ?? [])
}

export function renderBaseFlowCard(input: BaseFlowCardInput): string {
  const tokens = normalizeBaseFlowTokens(input)
  const lines = renderBaseFlowLines(tokens)
  if (!Array.isArray(input) && input.laneSummary) {
    const summary = `lanes: new_pair=<b>${input.laneSummary.newPair ?? 0}</b> │ burst=<b>${input.laneSummary.volumeBurst ?? 0}</b> │ smart_wallet=<b>${input.laneSummary.smartWalletIn ?? 0}</b> │ x_tagged=<b>${input.laneSummary.xTagged ?? 0}</b>`
    const factories = input.factories && input.factories.length > 0 ? `factories: <code>${input.factories.join(', ')}</code>` : null
    return renderCard('🔵 Base Flow', [summary, ...(factories ? [factories] : []), ...lines])
  }
  return renderCard('🔵 Base Flow', renderBaseFlowLines(tokens))
}

export function renderCopycatCandidatesCard(tokens: Array<{
  symbol: string
  chain: string
  address: string
  selectionVerdict?: string | undefined
  signalTier?: string | undefined
  copycatRationale?: string | undefined
  nextLikelyTickers?: string[] | undefined
}>): string {
  if (tokens.length === 0) {
    return renderCard('🧬 Copycat Candidates', ['No copycat-ready candidates right now.'])
  }

  const lines = tokens.slice(0, 6).map((token, index) => {
    const parts = [
      `<b>${index + 1}. $${token.symbol}</b> ${chainIcon(token.chain)}`,
      token.selectionVerdict ? `<b>${token.selectionVerdict}</b>` : '',
      token.signalTier ? `<i>${token.signalTier}</i>` : '',
    ].filter(Boolean)
    const nextTickers = (token.nextLikelyTickers ?? []).slice(0, 3).map(escapeHtml).join(', ')
    const rationale = token.copycatRationale ? escapeHtml(truncateLine(token.copycatRationale, 120)) : 'No rationale.'
    
    const links = token.address ? ` │ ${gmgnLink(token.chain, token.address)} │ ${clankerLink(token.address)} │ ${dexLink(token.address)}` : ''

    return [
      parts.join(' │ ') + links,
      `   ↳ <i>${rationale}</i>`,
      ...(nextTickers.length > 0 ? [`   ↳ next: <code>${nextTickers}</code>`] : []),
    ].join('\n')
  })

  return renderCard('🧬 Copycat Candidates', lines)
}

function timeAgoFrom(timestamp: number): string {
  const diff = Date.now() - timestamp
  const minutes = Math.max(0, Math.floor(diff / 60_000))
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days > 0) return `${days}d`
  if (hours > 0) return `${hours}h`
  if (minutes > 0) return `${minutes}m`
  return 'now'
}

function chainIcon(chain: string): string {
  if (chain === 'solana') return '◎'
  if (chain === 'bsc') return '🟡'
  if (chain === 'base') return '🔵'
  return '⛓'
}

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`
}

function dexLink(address: string): string {
  return `<a href="https://dexscreener.com/base/${address}">[Dex]</a>`
}

function clankerLink(address: string): string {
  return `<a href="https://www.clanker.world/clanker/${address}">[🌐]</a>`
}

function gmgnLink(chain: string, address: string): string {
  const c = chain === 'solana' ? 'sol' : chain === 'base' ? 'base' : 'bsc'
  return `<a href="https://gmgn.ai/${c}/token/${address}">[GMGN]</a>`
}

function scanLink(txHash: string): string {
  return `<a href="https://basescan.org/tx/${txHash}">[View Tx]</a>`
}

export function renderActiveTokensCard(tokens: DeployedToken[]): string {
  const items = tokens.slice(0, 8).map((token, index) => {
    const volume = token.volume24h > 0 ? `$${Math.round(token.volume24h).toLocaleString()}` : 'n/a'
    const address = token.address
    return `<b>${index + 1}. $${token.symbol}</b>\n   ↳ <code>${address}</code>\n   ↳ ${gmgnLink('base', address)} │ ${clankerLink(address)} │ ${dexLink(address)}\n   ↳ vol: <b>${volume}</b> │ fees: <b>${token.totalFeesClaimedETH.toFixed(5)} ETH</b>`
  })

  return renderCard(`🟢 Active Tokens (${tokens.length})`, items)
}

export function renderAllTokensCard(tokens: DeployedToken[]): string {
  const totalFees = tokens.reduce((acc, t) => acc + (t.totalFeesClaimedETH || 0), 0)
  const active = tokens.filter((t) => t.status === 'active')
  const dead = tokens.filter((t) => t.status === 'dead')
  const pending = tokens.filter((t) => t.status === 'pending')

  const lines: string[] = [
    `💰 <b>Total Fees</b>: <code>${totalFees.toFixed(5)} ETH</code>`,
    `📈 <b>active</b>: ${active.length} │ 💀 <b>dead</b>: ${dead.length}`,
    ''
  ]

  if (active.length > 0) {
    lines.push('<b>🟢 ACTIVE</b>')
    active.slice(0, 5).forEach((token) => {
      lines.push(
        `▸ <b>$${token.symbol}</b> ${chainIcon(token.sourceChain)}`,
        `  ↳ <code>${token.address}</code>\n  ↳ ${gmgnLink('base', token.address)} │ ${clankerLink(token.address)} │ ${dexLink(token.address)} │ fees: <b>${token.totalFeesClaimedETH.toFixed(5)} ETH</b>`
      )
    })
    if (active.length > 5) lines.push(`  <i>...and ${active.length - 5} more active</i>`)
    lines.push('')
  }

  if (pending.length > 0) {
    lines.push('<b>⏳ PENDING</b>')
    pending.slice(0, 3).forEach((token) => {
      lines.push(`▸ <b>$${token.symbol}</b> → <code>${shortAddr(token.address)}</code>`)
    })
    lines.push('')
  }

  if (dead.length > 0) {
    lines.push('<b>💀 ARCHIVED</b>')
    dead.slice(0, 5).forEach((token) => {
      lines.push(
        `▸ <b>$${token.symbol}</b> <code>${token.address}</code>`,
        `  ↳ ${clankerLink(token.address)} │ fees: <b>${token.totalFeesClaimedETH.toFixed(5)} ETH</b> │ ${timeAgoFrom(token.deployedAt)}`
      )
    })
    if (dead.length > 5) lines.push(`  <i>...and ${dead.length - 5} more archived</i>`)
  }

  return renderCard(`📑 All Tokens (${tokens.length})`, lines)
}

export function renderClaimSummaryCard(args: {
  totalActive: number
  claimed: Array<{ symbol: string; txHash: string }>
  failed: string[]
}): string {
  const lines = [
    renderMetricRows([
      ['Active checked', `<b>${args.totalActive}</b>`],
      ['Claimed', `<b>${args.claimed.length}</b>`],
      ['Failed', `<b>${args.failed.length}</b>`],
    ]),
  ]

  if (args.claimed.length > 0) {
    lines.push('', '<b>🚀 CLAIMS</b>', ...args.claimed.slice(0, 5).map((entry) => `▸ <b>$${entry.symbol}</b> │ ${scanLink(entry.txHash)}`))
  }

  if (args.failed.length > 0) {
    lines.push('', '<b>SKIPPED / FAILED</b>', ...args.failed.slice(0, 5).map((symbol) => `▸ <b>$${symbol}</b>`))
  }

  if (args.claimed.length === 0 && args.failed.length === 0) {
    lines.push('', '<i>No fees available to claim.</i>')
  }

  return renderCard(args.claimed.length > 0 ? '✅ CLAIM SUMMARY' : '⚠️ CLAIM SUMMARY', lines)
}

export function renderManagerSummaryCard(args: {
  totalTokens: number;
  claimsPerformed: number;
  totalFeesClaimedETH: number;
  nextRunAt: number | null;
}): string {
  const nextRun = args.nextRunAt ? new Date(args.nextRunAt).toLocaleTimeString('en-GB') : 'n/a'
  return renderCard('💼 MANAGER SUMMARY', [
    renderKeyValue('Tokens Active', `<b>${args.totalTokens}</b>`),
    renderKeyValue('Claims Done', `<b>${args.claimsPerformed}</b>`),
    renderKeyValue('Total Fees', `<code>${args.totalFeesClaimedETH.toFixed(5)} ETH</code>`),
    renderKeyValue('Next Cycle', `<code>${nextRun}</code>`),
  ])
}

function formatHighlightLine(line: string): string {
  const match = line.match(/^([^:–—-]{4,30})\s*(:|–|—|-)\s+(.+)$/)
  if (match) {
    const title = match[1] || ''
    const detail = match[3] || ''
    return `<b>${title.charAt(0).toUpperCase() + title.slice(1)}</b>: ${detail}`
  }
  return line
}

function collectHighlights(result: string): string[] {
  const lower = result.toLowerCase()
  const highlights: string[] = []

  if (lower.includes('base-flow') || lower.includes('baseflow')) {
    highlights.push('<b>BaseFlow checks</b>: Completed')
  }
  if (lower.includes('cross-chain trending') || lower.includes('cross‑chain trending') || lower.includes('cross-chain')) {
    highlights.push('<b>Cross-chain shortlist</b>: Reviewed')
  }
  const defensiveMatch = result.match(/defensive(?: mode)?(?: \(confidence ?(\d+)%\))?/i)
  if (defensiveMatch) {
    highlights.push(defensiveMatch[1] ? `<b>Operator mode</b>: Defensive (${defensiveMatch[1]}%)` : '<b>Operator mode</b>: Defensive')
  }
  const immediateMatch = result.match(/no immediate urgency|not immediate|no high-confidence immediate deploy opportunities/i)
  if (immediateMatch) {
    highlights.push('<b>Deploy candidates</b>: None identified')
  }

  const numbered = result
    .split('\n')
    .map((line) => sanitizeNarrative(line))
    .filter((line) => /^\d+\.\s+/.test(line))
    .map((line) => line.replace(/^\d+\.\s+/, ''))

  for (const item of numbered) {
    if (highlights.length >= 4) break
    if (item.toLowerCase().startsWith('action:')) continue
    if (item.includes('|') || item.includes('---')) continue // Skip table fragments
    if (item.length === 0) continue
    const formatted = formatHighlightLine(truncateLine(item, 120))
    if (!highlights.some((existing) => existing.toLowerCase() === formatted.toLowerCase())) {
      highlights.push(formatted)
    }
  }

  return highlights.slice(0, 4)
}

export function renderScreenerResultCard(result: string): string {
  const clean = sanitizeNarrative(result)
  const lower = clean.toLowerCase()
  const decision =
    lower.includes('skip') ||
    lower.includes('no deployment') ||
    lower.includes('no deploy') ||
    lower.includes('skipping') ||
    lower.includes('no suitable')
      ? 'skip'
      : lower.includes('deployed') || lower.includes('deployment was made')
        ? 'deploy'
        : 'review'
  const highlights = collectHighlights(result)

  const icon = decision === 'deploy' ? '🚀' : decision === 'skip' ? '⏭️' : '👀'
  return renderCard(`${icon} SCREENER COMPLETE`, [
    renderKeyValue('Decision', `<b>${decision.toUpperCase()}</b>`),
    ...(highlights.length > 0 ? ['', ...renderList(highlights).split('\n')] : ['<i>No notable signals this cycle.</i>']),
  ])
}

function extractActionLines(result: string): string[] {
  const bulletLines = result
    .split('\n')
    .map((line) => sanitizeNarrative(line))
    .filter((line) => line.length > 0)
    .filter((line) => /^([-*•]|\d+\.)\s+/.test(line))
    .map((line) => line.replace(/^([-*•]|\d+\.)\s+/, ''))

  if (bulletLines.length > 0) {
    return bulletLines.slice(0, 4).map((line) => truncateLine(line, 140))
  }

  const normalized = sanitizeNarrative(result)
  if (normalized.length === 0) return []

  return normalized
    .split(/(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 3)
    .map((line) => truncateLine(line, 140))
}

export function renderAiResultCard(result: string): string {
  const lines = extractActionLines(result)
  return renderCard('🤖 EXECUTOR AI', lines.length > 0 ? lines.map(l => `▸ ${escapeHtml(l)}`) : ['<i>No response.</i>'])
}

export function renderRuntimeHealthCard(args: {
  runtimeHealth: RuntimeHealthSnapshot
  screenerEnabled: boolean
  managerEnabled: boolean
  sourceSnapshot: SourceHealthSnapshot
}): string {
  const uptime = args.runtimeHealth.telegram.lastStartedAt ? timeAgoFrom(args.runtimeHealth.telegram.lastStartedAt) : 'n/a'
  const sourceItems = Object.values(args.sourceSnapshot).map((entry) => {
    const icon = entry.status === 'healthy' ? '🟢' : entry.status === 'degraded' ? '🟡' : entry.status === 'cooldown' ? '🟠' : '⚪'
    const seen = entry.lastSuccessAt ? ` (seen ${timeAgoFrom(entry.lastSuccessAt)} ago)` : entry.status === 'idle' ? ' (idle)' : ' (no success)'
    return `${icon} <b>${sourceLabel(entry.source)}</b>${seen}`
  })

  return renderCard('🩺 RUNTIME HEALTH', [
    '<b>🤖 AGENTS</b>',
    `▸ Screener: ${args.screenerEnabled ? '🟢 running' : '⏸ paused'}`,
    `▸ Manager: ${args.managerEnabled ? '🟢 running' : '⏸ paused'}`,
    '',
    '<b>📱 INTERFACE</b>',
    `▸ Telegram: ${args.runtimeHealth.telegram.status === 'ready' ? '🟢 ready' : `🟡 ${args.runtimeHealth.telegram.status}`}`,
    `▸ Uptime: <code>${uptime}</code>`,
    '',
    '<b>🛰 SOURCES</b>',
    ...sourceItems,
    '',
    `<i>Last updated: ${args.runtimeHealth.updatedAt ? new Date(args.runtimeHealth.updatedAt).toLocaleTimeString('en-GB') : 'n/a'}</i>`
  ])
}

export function renderSourceAlertCard(source: string, message: string): string {
  return renderCard('⚠️ SOURCE ALERT', [
    renderKeyValue('Source', `<b>${source.toUpperCase()}</b>`),
    renderKeyValue('Issue', `<i>${truncateLine(sanitizeNarrative(message), 180)}</i>`),
  ])
}

export function renderErrorCard(scope: string, error: string): string {
  return renderCard(`🚨 ${scope.toUpperCase()}`, [
    renderKeyValue('Issue', `<code>${truncateLine(sanitizeNarrative(error), 220)}</code>`),
  ])
}

export { LINE }
