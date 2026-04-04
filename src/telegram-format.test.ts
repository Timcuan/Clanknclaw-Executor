import { describe, expect, it } from 'vitest'
import { renderActiveTokensCard, renderAiResultCard, renderAllTokensCard, renderBaseFlowCard, renderBaseFlowLines, renderCard, renderClaimSummaryCard, renderCopycatCandidatesCard, renderManagerSummaryCard, renderMetricRows, renderRuntimeHealthCard, renderScreenerCandidatesCard, renderScreenerResultCard, renderScreenerStartCard, renderSourceHealthCard, renderStatusBadge } from './telegram-format.js'
import type { DeployedToken } from './types.js'

describe('telegram-format', () => {
  it('renders cards with a consistent header and divider', () => {
    const card = renderCard('Control', ['line 1', 'line 2'])
    expect(card).toContain('✦ <b>CONTROL</b>')
    expect(card).toContain('┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈')
    expect(card).toContain('line 1')
  })

  it('renders metric rows and status badges for compact telegram output', () => {
    expect(renderMetricRows([
      ['Balance', '<b>1.0 ETH</b>'],
      ['Mode', '<b>dynamic</b>'],
    ])).toContain('▸ <b>Balance</b>: <b>1.0 ETH</b>')
    expect(renderStatusBadge(true)).toBe('🟢 running')
    expect(renderStatusBadge(false)).toBe('⏸ paused')
  })

  it('compresses verbose screener narratives into an operator summary card', () => {
    const text = renderScreenerResultCard(`The cycle ran the required checks:

1. **Base-flow** returned a single candidate (BAGOFUCKS) with a high signal tier but no immediate urgency.
2. **Cross-chain trending** returned three high-tier Solana tokens (USOR, UGOR, butt). All have a deployUrgency of **review**, not immediate.
3. **Market intelligence** indicates a defensive mode (confidence 25%) and advises avoiding deployers tags.
4. **Deploy history** shows none of the top Solana symbols have been deployed recently.

Given the defensive stance, no deployment meets the confidence threshold for this cycle.

**Action:** Sent a Telegram notification - "No high-confidence immediate deploy opportunities this cycle. Skipping."`)

    expect(text).toContain('✦ <b>⏭️ SCREENER COMPLETE</b>')
    expect(text).toContain('Decision')
    expect(text).toContain('SKIP')
    expect(text).toContain('<b>BaseFlow checks</b>: Completed')
    expect(text).toContain('<b>Cross-chain shortlist</b>: Reviewed')
    expect(text).not.toContain('The cycle ran the required checks')
    expect(text).not.toContain('Sent a Telegram notification')
  })

  it('renders source health in a compact operator-facing format', () => {
    const text = renderSourceHealthCard({
      gmgn: { source: 'gmgn', status: 'cooldown', lastError: 'cooldown active', consecutiveFailures: 2, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: 2 },
      twitter: { source: 'twitter', status: 'degraded', lastError: 'rate limit reached on provider', consecutiveFailures: 1, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: 2 },
      farcaster: { source: 'farcaster', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
      base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
      zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
    })

    expect(text).toContain('✦ <b>🛰 SOURCE HEALTH</b>')
    expect(text).toContain('GMGN')
    expect(text).toContain('retry')
    expect(text).not.toContain('fails')
    expect(text).not.toContain('cooldown active')
  })

  it('renders runtime health without nesting another card', () => {
    const text = renderRuntimeHealthCard({
      runtimeHealth: {
        updatedAt: 1,
        telegram: { status: 'ready', lastError: null, lastStartedAt: 1 },
        relay: { enabled: false, status: "disabled", lastAttemptAt: null, lastSuccessAt: null, lastError: null, lastLatencyMs: 0 },
        sources: {
          gmgn: { source: 'gmgn', status: 'cooldown', lastError: null, consecutiveFailures: 1, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: 2 },
          twitter: { source: 'twitter', status: 'degraded', lastError: 'quota', consecutiveFailures: 1, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: null },
          farcaster: { source: 'farcaster', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
          base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
          zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
        },
      },
      screenerEnabled: true,
      managerEnabled: false,
      sourceSnapshot: {
        gmgn: { source: 'gmgn', status: 'cooldown', lastError: null, consecutiveFailures: 1, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: 2 },
        twitter: { source: 'twitter', status: 'degraded', lastError: 'quota', consecutiveFailures: 1, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: null },
        farcaster: { source: 'farcaster', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
        base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
        zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
      },
    })

    expect(text).toContain('✦ <b>🩺 RUNTIME HEALTH</b>')
    expect(text).toContain('<b>🛰 SOURCES</b>')
    expect(text).not.toContain('✦ <b>🛰 SOURCE HEALTH</b>')
  })

  it('formats AI chat replies into compact operator bullets', () => {
    const text = renderAiResultCard(`1. Wallet signer is configured correctly.\n2. BaseFlow is quiet right now.\n3. No action needed unless you want to force a screen.`)

    expect(text).toContain('✦ <b>🤖 EXECUTOR AI</b>')
    expect(text).toContain('Wallet signer is configured correctly')
    expect(text).not.toContain('1.')
  })

  it('returns base flow lines without relying on rendered card splitting', () => {
    const lines = renderBaseFlowLines([
      { symbol: 'BNKR', baseFitScore: 88, freshnessScore: 94, launchStyle: 'fair_launch', narrativeCluster: 'bankr base meme' },
      { symbol: 'ZORA', baseFitScore: 77, freshnessScore: 91, launchStyle: 'creator_coin' },
    ])

    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('BNKR')
    expect(lines[0]).toContain('<i>bankr base meme</i>')
  })

  it('renders a lane-aware base flow card', () => {
    const text = renderBaseFlowCard({
      factories: ['bankr', 'zora'],
      laneSummary: {
        newPair: 2,
        volumeBurst: 1,
        smartWalletIn: 1,
        xTagged: 1,
      },
      candidates: [
        { symbol: 'BNKR', baseFitScore: 88, freshnessScore: 94, launchStyle: 'fair_launch' },
      ],
    })

    expect(text).toContain('new_pair')
    expect(text).toContain('bankr, zora')
    expect(text).toContain('BNKR')
  })

  it('renders copycat candidates as a compact operator board', () => {
    const text = renderCopycatCandidatesCard([
      {
        symbol: 'COPY',
        chain: 'solana',
        address: 'So11111111111111111111111111111111111111111',
        selectionVerdict: 'front-run',
        signalTier: 'high',
        copycatRationale: 'high confidence: strong volume and strong swaps.',
        nextLikelyTickers: ['COPYX', 'COPYAI'],
      },
    ])

    expect(text).toContain('✦ <b>🧬 COPYCAT CANDIDATES</b>')
    expect(text).toContain('COPY')
    expect(text).toContain('<b>front-run</b>')
    expect(text).toContain('COPYX')
  })

  it('renders active and all token cards in compact summary form', () => {
    const activeToken: DeployedToken = {
      address: '0x1111111111111111111111111111111111111111',
      name: 'Bankr',
      symbol: 'BNKR',
      chainId: 8453,
      deployedAt: Date.now() - 5 * 60_000,
      txHash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      tokenAdmin: '0x2222222222222222222222222222222222222222',
      trackedWalletLabel: 'alpha',
      sourceChain: 'base',
      sourceTokenAddress: '0x3333333333333333333333333333333333333333',
      sourceTokenSymbol: 'BNKR',
      triggerSignal: 'bankrbot',
      status: 'active',
      totalFeesClaimedETH: 0.01234,
      lastChecked: Date.now(),
      volume24h: 123456,
      snapshotHistory: [],
    }
    const deadToken: DeployedToken = {
      address: '0x4444444444444444444444444444444444444444',
      name: 'Ugor',
      symbol: 'UGOR',
      chainId: 8453,
      deployedAt: Date.now() - 60 * 60_000,
      txHash: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      tokenAdmin: '0x5555555555555555555555555555555555555555',
      trackedWalletLabel: 'beta',
      sourceChain: 'solana',
      sourceTokenAddress: 'So11111111111111111111111111111111111111111',
      sourceTokenSymbol: 'UGOR',
      triggerSignal: 'gmgn',
      status: 'dead',
      totalFeesClaimedETH: 0,
      lastChecked: Date.now(),
      volume24h: 0,
      snapshotHistory: [],
    }

    const active = renderActiveTokensCard([activeToken])
    const all = renderAllTokensCard([activeToken, deadToken])

    expect(active).toContain('✦ <b>🟢 ACTIVE TOKENS (1)</b>')
    expect(active).toContain('BNKR')
    expect(active).toContain('fees')
    expect(all).toContain('✦ <b>📑 ALL TOKENS (2)</b>')
    expect(all).toContain('UGOR')
    expect(all).toContain('💀')
  })

  it('renders a single claim summary instead of per-token noise', () => {
    const text = renderClaimSummaryCard({
      totalActive: 3,
      claimed: [
        { symbol: 'BNKR', txHash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
      ],
      failed: ['UGOR'],
    })

    expect(text).toContain('CLAIM SUMMARY')
    expect(text).toContain('▸ <b>Active checked</b>')
    expect(text).toContain('▸ <b>$BNKR</b>')
    expect(text).toContain('UGOR')
  })

  it('renders screener start and candidate summary cards', () => {
    const start = renderScreenerStartCard({ totalSources: 5, healthySources: 3, relayStatus: 'healthy' })
    expect(start).toContain('SCREENER START')
    expect(start).toContain('3/5 healthy')

    const candidates = renderScreenerCandidatesCard([
      { symbol: 'BNKR', chain: 'base', score: 88.5, verdict: 'deploy', reason: 'Strong BaseFit' },
      { symbol: 'UGOR', chain: 'solana', score: 45.2, verdict: 'skip', reason: 'Low liquidity' },
    ])
    expect(candidates).toContain('SCREENER CANDIDATES')
    expect(candidates).toContain('BNKR')
    expect(candidates).toContain('88.5')
    expect(candidates).toContain('🚀')
    expect(candidates).toContain('Strong BaseFit')
  })

  it('renders manager summary card', () => {
    const text = renderManagerSummaryCard({
      totalTokens: 5,
      claimsPerformed: 2,
      totalFeesClaimedETH: 0.12345,
      nextRunAt: 1711785600000,
    })
    expect(text).toContain('MANAGER SUMMARY')
    expect(text).toContain('0.12345 ETH')
    expect(text).toContain('Next Cycle')
  })
})
