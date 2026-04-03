import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockLessonsGetRecent,
  mockOperatorDecisionsGetRecent,
  mockStateListTokens,
  mockLoadRuntimeHealthSnapshot,
} = vi.hoisted(() => ({
  mockLessonsGetRecent: vi.fn().mockResolvedValue([
    {
      id: 'lesson-1',
      outcome: 'profitable',
      content: 'Bankr bursts with smart-wallet confirmation are paying faster than cross-chain copycats.',
      role: 'SCREENER',
      pinned: false,
      createdAt: 300,
      confidence: 0.8,
    },
  ]),
  mockOperatorDecisionsGetRecent: vi.fn().mockResolvedValue([
    {
      id: 'decision-1',
      decision: 'approve',
      focusKey: 'crosschain:0',
      lane: 'crosschain',
      symbol: 'SOLA',
      address: 'source',
      chain: 'solana',
      summary: 'approved SOLA for deploy review',
      createdAt: 350,
    },
  ]),
  mockStateListTokens: vi.fn().mockResolvedValue([
    {
      address: '0x1111111111111111111111111111111111111111',
      name: 'Alpha',
      symbol: 'ALPHA',
      chainId: 8453,
      deployedAt: 200,
      txHash: '0xhash',
      tokenAdmin: '0x9999999999999999999999999999999999999999',
      trackedWalletLabel: 'bankr-alpha',
      sourceChain: 'solana',
      sourceTokenAddress: 'source',
      sourceTokenSymbol: 'SRC',
      triggerSignal: 'base_burst',
      status: 'active',
      totalFeesClaimedETH: 0.25,
      lastChecked: 250,
      volume24h: 150000,
      snapshotHistory: [],
    },
  ]),
  mockLoadRuntimeHealthSnapshot: vi.fn().mockResolvedValue({
    updatedAt: 100,
    telegram: { status: 'ready', lastError: null, lastStartedAt: 90 },
    relay: { enabled: true, status: 'healthy', lastAttemptAt: 99, lastSuccessAt: 99, lastError: null },
    sources: {
      gmgn: { source: 'gmgn', status: 'cooldown', lastAttemptAt: null, lastSuccessAt: null, lastError: '403', consecutiveFailures: 2, nextRetryAt: null },
      dexscreener: { source: 'dexscreener', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
      geckoterminal: { source: 'geckoterminal', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
      twitter: { source: 'twitter', status: 'degraded', lastAttemptAt: null, lastSuccessAt: null, lastError: 'api down', consecutiveFailures: 1, nextRetryAt: null },
      base: { source: 'base', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
      zora: { source: 'zora', status: 'idle', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    },
  }),
}))

vi.mock('../../lessons.js', () => ({
  lessons: {
    getRecent: mockLessonsGetRecent,
  },
}))

vi.mock('../../operator-decisions.js', () => ({
  operatorDecisions: {
    getRecent: mockOperatorDecisionsGetRecent,
  },
}))

vi.mock('../../state.js', () => ({
  state: {
    listTokens: mockStateListTokens,
  },
}))

vi.mock('../../runtime-health.js', () => ({
  loadRuntimeHealthSnapshot: mockLoadRuntimeHealthSnapshot,
}))

describe('buildEventFeed', () => {
  beforeEach(() => {
    mockLessonsGetRecent.mockClear()
    mockOperatorDecisionsGetRecent.mockClear()
    mockStateListTokens.mockClear()
    mockLoadRuntimeHealthSnapshot.mockClear()
  })

  it('builds a compact operator event feed from lessons, token state, and source issues', async () => {
    const { buildEventFeed } = await import('./event-feed.js')

    const events = await buildEventFeed()

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'token',
          title: expect.stringContaining('ALPHA'),
        }),
        expect.objectContaining({
          kind: 'source',
          title: expect.stringContaining('twitter'),
        }),
        expect.objectContaining({
          kind: 'lesson',
          title: expect.stringContaining('Lesson'),
        }),
        expect.objectContaining({
          kind: 'decision',
          title: expect.stringContaining('approve'),
        }),
      ]),
    )
  })
})
