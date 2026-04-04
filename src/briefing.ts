import { getAgentControlStatus } from './agent-control.js'
import { createLogger } from './logger.js'
import { buildMarketIntelligence } from './market-intelligence.js'
import { state } from './state.js'
import { sendMessage } from './telegram.js'
import { renderBaseFlowLines, renderCard, renderList, renderMetricRows, renderStatusBadge } from './telegram-format.js'
import { fetchBaseActivity } from './discovery/base/ecosystem.js'
import { getSignerWallet, getWalletBalanceSummary } from './wallet.js'
import { BRIEFING_NARRATIVE_PROMPT } from './prompt.js'
import OpenAI from 'openai'

const log = createLogger('briefing')

function getClient(): OpenAI {
  return new OpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey: process.env['OPENROUTER_API_KEY'] ?? '',
    defaultHeaders: { 'HTTP-Referer': 'https://github.com/executor', 'X-Title': 'Executor' },
  })
}

function formatTimestamp(timestamp: number | null): string {
  if (timestamp === null) return 'n/a'
  return new Date(timestamp).toLocaleString('en-GB', { hour12: false })
}

export async function buildMorningBriefing(): Promise<string> {
  const signerWallet = getSignerWallet()
  const [status, tokens, balance, intelligence, baseFlow, config] = await Promise.all([
    Promise.resolve(getAgentControlStatus()),
    state.listTokens(),
    getWalletBalanceSummary(signerWallet),
    buildMarketIntelligence(),
    fetchBaseActivity(),
    import('./config.js').then(m => m.getConfig())
  ])

  const activeTokens = tokens.filter((t) => t.status === 'active')
  const totalEthInvested = activeTokens.reduce((acc, t) => {
    const entry = t.entryPriceEth ? parseFloat(t.entryPriceEth) : 0
    return acc + (entry / 1e18)
  }, 0)
  const avgRoi = activeTokens.length > 0
    ? activeTokens.reduce((acc, t) => acc + (t.roiPercent ?? 0), 0) / activeTokens.length
    : 0

  // Narrative generation
  let narrative = 'Briefing intelligence offline.'
  try {
    const client = getClient()
    const dataSummary = `
Portfolio: ${activeTokens.length} active positions. Total ETH In: ${totalEthInvested.toFixed(4)}. Avg ROI: ${avgRoi.toFixed(1)}%.
Market Meta: ${intelligence.currentMeta.join(', ')}. Emerging: ${intelligence.emergingMeta.join(', ')}.
Operator Mode: ${intelligence.operatorConfidence.mode} (${intelligence.operatorConfidence.score}/100).
Wallet: ${balance.balanceETH} ETH.
`.trim()

    const response = await client.chat.completions.create({
        model: config.llm.analysisModel,
        messages: [
            { role: 'system', content: BRIEFING_NARRATIVE_PROMPT },
            { role: 'user', content: dataSummary }
        ],
        temperature: 0.7,
        max_tokens: 300
    })
    narrative = response.choices[0]?.message.content || narrative
  } catch (err) {
    log.error({ err }, 'Narrative generation failed')
  }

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
    narrative,
    '',
    renderMetricRows([
      ['Portfolio ROI', `<b>${avgRoi.toFixed(1)}%</b> (${totalEthInvested.toFixed(3)} ETH In)`],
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
