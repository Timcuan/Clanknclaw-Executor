import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockGetAgentControlAction,
  mockGetDeployPreferencesAction,
  mockGetWalletConfigAction,
  mockIsRelayEnabled,
  mockLoadRuntimeHealthSnapshot,
  mockGetSourceHealth,
  mockBuildEventFeed,
  mockBuildDiscoverySnapshot,
  mockOperatorDecisionsGetRecent,
} = vi.hoisted(() => ({
  mockGetAgentControlAction: vi.fn(() => ({
    initialized: true,
    agents: {
      screener: { enabled: true, intervalMs: 300000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
      manager: { enabled: false, intervalMs: 1800000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
    },
  })),
  mockGetDeployPreferencesAction: vi.fn().mockResolvedValue({
    deployment: { fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 10 } },
    operations: { quietHoursEnabled: false, morningBriefingEnabled: true, morningBriefingTime: '07:00' },
  }),
  mockGetWalletConfigAction: vi.fn().mockResolvedValue({
    signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    canonicalWallet: '0x9999999999999999999999999999999999999999',
    signerPrivateKeyConfigured: false,
    tokenAdmin: '0x9999999999999999999999999999999999999999',
    feeRecipient: '0x9999999999999999999999999999999999999999',
    overrides: {},
  }),
  mockIsRelayEnabled: vi.fn(() => true),
  mockLoadRuntimeHealthSnapshot: vi.fn().mockResolvedValue({
    updatedAt: 100,
    telegram: { status: 'ready', lastError: null, lastStartedAt: 90 },
    relay: { enabled: true, status: 'healthy', lastAttemptAt: 99, lastSuccessAt: 99, lastError: null },
    sources: null,
  }),
  mockGetSourceHealth: vi.fn(() => ({
    gmgn: { source: 'gmgn', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    dexscreener: { source: 'dexscreener', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    geckoterminal: { source: 'geckoterminal', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    twitter: { source: 'twitter', status: 'degraded', lastAttemptAt: null, lastSuccessAt: null, lastError: 'api down', consecutiveFailures: 1, nextRetryAt: null },
    base: { source: 'base', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    zora: { source: 'zora', status: 'idle', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
  })),
  mockBuildEventFeed: vi.fn().mockResolvedValue([
    { id: 'evt-1', kind: 'source', title: 'twitter degraded', detail: 'api down', timestamp: 100 },
  ]),
  mockBuildDiscoverySnapshot: vi.fn().mockResolvedValue({
    base: {
      factories: ['bankr'],
      laneSummary: { newPair: 1, volumeBurst: 1, smartWalletIn: 0, xTagged: 1 },
      topSymbols: ['BNKR'],
      topCandidates: [{ symbol: 'BNKR', chain: 'base', address: '0x1111111111111111111111111111111111111111', urgency: 'immediate', score: 95, context: 'bankr', source: 'base', verdict: 'front-run', deployable: true }],
    },
    crosschain: {
      topSymbols: ['SOLA', 'BSCA'],
      topCandidates: [{ symbol: 'SOLA', chain: 'solana', address: 'So11111111111111111111111111111111111111111', urgency: 'review', score: 88, source: 'gmgn', verdict: 'watch', deployable: true }],
    },
    copycat: {
      topSymbols: ['COPY'],
      topCandidates: [{ symbol: 'COPY', chain: 'solana', address: 'So22222222222222222222222222222222222222222', score: 72, rationale: 'exact image ready', source: 'gmgn', verdict: 'watch', deployable: true }],
    },
  }),
  mockOperatorDecisionsGetRecent: vi.fn().mockResolvedValue([
    {
      id: 'decision-1',
      decision: 'approve',
      focusKey: 'crosschain:0',
      lane: 'crosschain',
      symbol: 'SOLA',
      address: 'So11111111111111111111111111111111111111111',
      chain: 'solana',
      summary: 'approved SOLA',
      createdAt: 101,
    },
  ]),
}))

vi.mock('../actions/admin.js', () => ({
  getAgentControlAction: mockGetAgentControlAction,
  getDeployPreferencesAction: mockGetDeployPreferencesAction,
  getWalletConfigAction: mockGetWalletConfigAction,
}))

vi.mock('../../relay-client.js', () => ({
  isRelayEnabled: mockIsRelayEnabled,
}))

vi.mock('../../runtime-health.js', () => ({
  loadRuntimeHealthSnapshot: mockLoadRuntimeHealthSnapshot,
}))

vi.mock('../../source-health.js', () => ({
  getSourceHealth: mockGetSourceHealth,
}))

vi.mock('./event-feed.js', () => ({
  buildEventFeed: mockBuildEventFeed,
}))

vi.mock('./discovery-snapshot.js', () => ({
  buildDiscoverySnapshot: mockBuildDiscoverySnapshot,
}))

vi.mock('../../operator-decisions.js', () => ({
  operatorDecisions: {
    getRecent: mockOperatorDecisionsGetRecent,
  },
}))

describe('system snapshot state', () => {
  beforeEach(() => {
    mockGetAgentControlAction.mockClear()
    mockGetDeployPreferencesAction.mockClear()
    mockGetWalletConfigAction.mockClear()
    mockIsRelayEnabled.mockClear()
    mockLoadRuntimeHealthSnapshot.mockClear()
    mockGetSourceHealth.mockClear()
    mockBuildEventFeed.mockClear()
    mockBuildDiscoverySnapshot.mockClear()
    mockOperatorDecisionsGetRecent.mockClear()
  })

  it('builds a unified control-plane snapshot', async () => {
    const { buildSystemSnapshot } = await import('./system-snapshot.js')

    const result = await buildSystemSnapshot()

    expect(result).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(Number),
        relay: expect.objectContaining({
          enabled: true,
          runtime: expect.objectContaining({ status: 'healthy' }),
        }),
        telegram: expect.objectContaining({ status: 'ready' }),
        sources: expect.objectContaining({
          twitter: expect.objectContaining({ status: 'degraded' }),
        }),
        agentControl: expect.objectContaining({
          agents: expect.objectContaining({
            screener: expect.objectContaining({ enabled: true }),
          }),
        }),
        wallet: expect.objectContaining({
          signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        }),
        deployPreferences: expect.objectContaining({
          operations: expect.objectContaining({ morningBriefingEnabled: true }),
        }),
        eventFeed: [
          expect.objectContaining({
            kind: 'source',
          }),
        ],
        discovery: expect.objectContaining({
          base: expect.objectContaining({
            topSymbols: ['BNKR'],
          }),
        }),
        recentDecisions: expect.arrayContaining([
          expect.objectContaining({
            decision: 'approve',
            symbol: 'SOLA',
          }),
        ]),
      }),
    )
  })
})
