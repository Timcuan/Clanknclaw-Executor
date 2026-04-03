import { describe, expect, it, vi } from 'vitest'

const { mockRunAgent } = vi.hoisted(() => ({
  mockRunAgent: vi.fn().mockResolvedValue('Relay healthy. Screener running.'),
}))

vi.mock('../agent.js', () => ({
  runAgent: mockRunAgent,
}))

describe('handleTuiChatInput', () => {
  it('maps explicit natural-language operator intents to safe commands', async () => {
    const { inferChatOperatorCommand } = await import('./chat.js')

    expect(inferChatOperatorCommand('please approve the focused candidate')).toBe('approve focus')
    expect(inferChatOperatorCommand('deploy this selected candidate now')).toBe('deploy focus')
    expect(inferChatOperatorCommand('blacklist current candidate')).toBe('blacklist focus')
    expect(inferChatOperatorCommand('next candidate')).toBe('focus next')
    expect(inferChatOperatorCommand('can you think about this?')).toBeNull()
  })

  it('routes free-form input to GENERAL agent with grounded snapshot context', async () => {
    const { handleTuiChatInput } = await import('./chat.js')

    const result = await handleTuiChatInput(
      'what is the current status?',
      {
        generatedAt: 1,
        relay: { enabled: true, runtime: { enabled: true, status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null } },
        telegram: { status: 'ready', lastError: null, lastStartedAt: null },
        sources: {
          gmgn: { source: 'gmgn', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
          dexscreener: { source: 'dexscreener', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
          geckoterminal: { source: 'geckoterminal', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
          twitter: { source: 'twitter', status: 'degraded', lastAttemptAt: null, lastSuccessAt: null, lastError: 'api down', consecutiveFailures: 1, nextRetryAt: null },
          base: { source: 'base', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
          zora: { source: 'zora', status: 'idle', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        },
        agentControl: {
          initialized: true,
          agents: {
            screener: { enabled: true, intervalMs: 300000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
            manager: { enabled: false, intervalMs: 1800000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
          },
        },
        wallet: {
          signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          signerPrivateKeyConfigured: false,
          canonicalWallet: '0x9999999999999999999999999999999999999999',
          tokenAdmin: '0x9999999999999999999999999999999999999999',
          feeRecipient: '0x9999999999999999999999999999999999999999',
          overrides: {},
        },
        deployPreferences: {
          signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          signerPrivateKeyConfigured: false,
          canonicalWallet: '0x9999999999999999999999999999999999999999',
          tokenAdmin: '0x9999999999999999999999999999999999999999',
          feeRecipient: '0x9999999999999999999999999999999999999999',
          deployment: { fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 10 }, minEthReserve: 0.05, defaultMarketCapEth: 10, vanityAddress: false },
          operations: { quietHoursEnabled: false, quietHoursStart: '22:00', quietHoursEnd: '06:00', morningBriefingEnabled: true, morningBriefingTime: '07:00', notificationLevel: 'info' },
        },
        eventFeed: [],
        discovery: {
          base: {
            factories: ['bankr'],
            laneSummary: { newPair: 1, volumeBurst: 1, smartWalletIn: 0, xTagged: 1 },
            topSymbols: ['BNKR'],
            topCandidates: [{ symbol: 'BNKR', chain: 'base', address: '0x1111111111111111111111111111111111111111', urgency: 'immediate', score: 95, context: 'bankr', source: 'base', verdict: 'front-run', deployable: true }],
          },
          crosschain: {
            topSymbols: ['SOLA'],
            topCandidates: [{ symbol: 'SOLA', chain: 'solana', address: 'So11111111111111111111111111111111111111111', urgency: 'review', score: 88, source: 'gmgn', verdict: 'watch', deployable: true }],
          },
          copycat: {
            topSymbols: ['COPY'],
            topCandidates: [{ symbol: 'COPY', chain: 'solana', address: 'So22222222222222222222222222222222222222222', score: 72, rationale: 'exact image ready', source: 'gmgn', verdict: 'watch', deployable: true }],
          },
        },
        recentDecisions: [],
      },
      'copycat:0',
    )

    expect(mockRunAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'GENERAL',
        userMessage: expect.stringContaining('TUI SNAPSHOT'),
      }),
    )
    expect(mockRunAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        userMessage: expect.stringContaining('focus=copycat:0'),
      }),
    )
    expect(mockRunAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        userMessage: expect.stringContaining('focusSymbol=COPY'),
      }),
    )
    expect(result).toEqual({
      role: 'assistant',
      content: 'Relay healthy. Screener running.',
    })
  })
})
