import { getAgentControlStatus } from './agent-control.js'
import { createLogger } from './logger.js'
import { buildMarketIntelligence } from './market-intelligence.js'
import { state } from './state.js'
import { sendMessage } from './telegram.js'
import { renderBaseFlowLines, renderCard, renderList, renderMetricRows, renderStatusBadge } from './telegram-format.js'
import { fetchBaseActivity } from './discovery/base/ecosystem.js'
import { getSignerWallet, getWalletBalanceSummary } from './wallet.js'

const log = createLogger('briefing')

function formatTimestamp(timestamp: number | null): string {
  if (timestamp === null) return 'n/a'
  return new Date(timestamp).toLocaleString('en-GB', { hour12: false })
}

export async function buildMorningBriefing(): Promise<string> {
  const signerWallet = getSignerWallet()
  const [status, tokens, balance, intelligence, baseFlow] = await Promise.all([
    Promise.resolve(getAgentControlStatus()),
    state.listTokens(),
    getWalletBalanceSummary(signerWallet),
    buildMarketIntelligence(),
    fetchBaseActivity(),
  ])

  const active = tokens.filter((token) => token.status === 'active')
  const totalFees = tokens.reduce((sum, token) => sum + token.totalFeesClaimedETH, 0)
  const topEarners = [...tokens]
    .sort((a, b) => b.totalFeesClaimedETH - a.totalFeesClaimedETH)
    .slice(0, 3)
    .filter((token) => token.totalFeesClaimedETH > 0)

  const topLine =
    topEarners.length > 0
      ? topEarners.map((token) => `$${token.symbol}:${token.totalFeesClaimedETH.toFixed(4)} ETH`).join(' | ')
      : 'none'

  return renderCard('🌅 Morning Briefing', [
    renderMetricRows([
      ['Balance', `<b>${balance.balanceETH} ETH${balance.balanceUSD === null ? '' : ` ($${balance.balanceUSD.toLocaleString()})`}</b>`],
      ['Tokens', `<b>${active.length}</b> active / <b>${tokens.length}</b> total`],
      ['Total claimed fees', `<b>${totalFees.toFixed(6)} ETH</b>`],
      ['Top earners', `<b>${topLine}</b>`],
      ['Operator mode', `<b>${intelligence.operatorConfidence.mode.toUpperCase()}</b> (${intelligence.operatorConfidence.score}/100)`],
      ['SCREENER', `<b>${renderStatusBadge(status.agents.screener.enabled)}</b> · next ${formatTimestamp(status.agents.screener.nextRunAt)}`],
      ['MANAGER', `<b>${renderStatusBadge(status.agents.manager.enabled)}</b> · next ${formatTimestamp(status.agents.manager.nextRunAt)}`],
    ]),
    '',
    '<b>Current Meta</b>',
    intelligence.currentMeta.length > 0 ? renderList(intelligence.currentMeta.map((tag) => tag.toUpperCase())) : '• none',
    '',
    '<b>Emerging Meta</b>',
    intelligence.emergingMeta.length > 0 ? renderList(intelligence.emergingMeta.map((tag) => tag.toUpperCase())) : '• none',
    '',
    '<b>Operator Confidence</b>',
    `• ${intelligence.operatorConfidence.rationale}`,
    '',
    '<b>Base Flow</b>',
    ...renderBaseFlowLines(baseFlow),
    ...(intelligence.avoidTags.length > 0
      ? ['', '<b>Avoid / Cooldown</b>', renderList(intelligence.avoidTags.map((tag) => tag.toUpperCase()))]
      : []),
  ])
}

export async function sendMorningBriefing(): Promise<void> {
  try {
    await sendMessage(await buildMorningBriefing())
  } catch (err) {
    log.error({ err }, 'Morning briefing failed')
  }
}
