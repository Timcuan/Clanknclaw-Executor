import { describe, expect, it } from 'vitest'
import { renderControlPlaneScreen } from './render.js'

describe('renderControlPlaneScreen', () => {
  it('renders a control-plane screen from unified snapshot data', () => {
    const output = renderControlPlaneScreen({
      generatedAt: Date.UTC(2026, 2, 30, 12, 0, 0),
      relay: {
        enabled: true,
        runtime: {
          enabled: true,
          status: 'healthy',
          lastAttemptAt: Date.UTC(2026, 2, 30, 11, 59, 0),
          lastSuccessAt: Date.UTC(2026, 2, 30, 11, 59, 0),
          lastError: null,
          lastLatencyMs: 45,
        },
      },
      telegram: {
        status: 'ready',
        lastError: null,
        lastStartedAt: Date.UTC(2026, 2, 30, 11, 58, 0),
      },
      sources: {
        gmgn: { source: 'gmgn', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        farcaster: { source: 'farcaster', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        twitter: { source: 'twitter', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        base: { source: 'base', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        zora: { source: 'zora', status: 'idle', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
      },
      agentControl: {
        initialized: true,
        agents: {
          screener: { enabled: true, intervalMs: 300_000, lastRunAt: null, nextRunAt: Date.UTC(2026, 2, 30, 12, 5, 0), scheduledAction: null },
          manager: { enabled: false, intervalMs: 1_800_000, lastRunAt: null, nextRunAt: null, scheduledAction: { action: 'start', at: Date.UTC(2026, 2, 30, 13, 0, 0) } },
        },
      },
      wallet: {
        signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        signerPrivateKeyConfigured: false,
        canonicalWallet: '0x9999999999999999999999999999999999999999',
        tokenAdmin: '0x9999999999999999999999999999999999999999',
        feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        overrides: { feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      },
      deployPreferences: {
        signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        signerPrivateKeyConfigured: false,
        canonicalWallet: '0x9999999999999999999999999999999999999999',
        tokenAdmin: '0x9999999999999999999999999999999999999999',
        feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        deployment: {
          fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 8 },
          minEthReserve: 0.05,
          defaultMarketCapEth: 10,
          vanityAddress: false,
        },
        operations: {
          quietHoursEnabled: true,
          quietHoursStart: '22:00',
          quietHoursEnd: '06:00',
          morningBriefingEnabled: true,
          morningBriefingTime: '07:15',
          notificationLevel: 'warning',
        },
      },
      eventFeed: [
        {
          id: 'evt-1',
          kind: 'source',
          title: 'twitter degraded',
          detail: 'api down',
          timestamp: Date.UTC(2026, 2, 30, 11, 58, 30),
        },
      ],
      discovery: {
        base: {
          factories: ['bankr', 'clanker'],
          laneSummary: {
            newPair: 2,
            volumeBurst: 1,
            smartWalletIn: 1,
            xTagged: 1,
          },
          topSymbols: ['BNKR', 'CLAW'],
          topCandidates: [
            { symbol: 'BNKR', chain: 'base', address: '0x1111111111111111111111111111111111111111', urgency: 'immediate', score: 95, context: 'bankr', source: 'base', verdict: 'front-run', deployable: true, description: undefined, imageUrl: undefined },
            { symbol: 'CLAW', chain: 'base', address: '0x2222222222222222222222222222222222222222', urgency: 'review', score: 80, context: 'clanker', source: 'base', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
          ],
        },
        crosschain: {
          topSymbols: ['SOLA', 'BSCA'],
          topCandidates: [
            { symbol: 'SOLA', chain: 'solana', address: 'So11111111111111111111111111111111111111111', urgency: 'review', score: 88, source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
            { symbol: 'BSCA', chain: 'bsc', address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', urgency: 'review', score: 77, source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
          ],
        },
        copycat: {
          topSymbols: ['COPY'],
          topCandidates: [
            { symbol: 'COPY', chain: 'solana', address: 'So22222222222222222222222222222222222222222', score: 72, rationale: 'exact image ready', source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
          ],
        },
      },
      recentDecisions: [
        {
          id: 'decision-1',
          decision: 'approve',
          focusKey: 'crosschain:0',
          lane: 'crosschain',
          symbol: 'SOLA',
          address: 'So11111111111111111111111111111111111111111',
          chain: 'solana',
          summary: 'approved SOLA',
          createdAt: Date.UTC(2026, 2, 30, 11, 59, 30),
        },
      ],
    }, {
      lastCommand: {
        ok: true,
        summary: 'pause screener',
      },
      commandHistory: ['pause screener', 'quietnotif warning'],
      chatMessages: [
        { role: 'user', content: 'status?' },
        { role: 'assistant', content: 'Relay healthy. Screener running.' },
      ],
    })

    expect(output).toContain('CLANK N CLAW CONTROL PLANE')
    expect(output).toContain('SYSTEM')
    expect(output).toContain('DISCOVERY')
    expect(output).toContain('FOCUS')
    expect(output).toContain('AGENTS')
    expect(output).toContain('SOURCES')
    expect(output).toContain('WALLET')
    expect(output).toContain('DEPLOY')
    expect(output).toContain('EVENTS')
    expect(output).toContain('COMMANDS')
    expect(output).toContain('PENDING ACTION')
    expect(output).toContain('FEEDBACK')
    expect(output).toContain('CHAT')
    expect(output).toContain('STATUS')
    expect(output).toContain('screener')
    expect(output).toContain('twitter')
    expect(output).toContain('notification level')
    expect(output).toContain('pause screener')
    expect(output).toContain('quietnotif warning')
    expect(output).toContain('watch mode')
    expect(output).toContain('Relay healthy. Screener running.')
    expect(output).toContain('crosschain top')
    expect(output).toContain('copycat top')
    expect(output).toContain('BNKR')
    expect(output).toContain('immediate')
  })

  it('renders pending action details when confirmation is required', () => {
    const output = renderControlPlaneScreen({
      generatedAt: Date.UTC(2026, 2, 30, 12, 0, 0),
      relay: { enabled: true, runtime: { enabled: true, status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, lastLatencyMs: 0 } },
      telegram: { status: 'ready', lastError: null, lastStartedAt: null },
      sources: {
        gmgn: { source: 'gmgn', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        farcaster: { source: 'farcaster', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        twitter: { source: 'twitter', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        base: { source: 'base', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        zora: { source: 'zora', status: 'idle', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
      },
      agentControl: {
        initialized: true,
        agents: {
          screener: { enabled: true, intervalMs: 300_000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
          manager: { enabled: true, intervalMs: 1_800_000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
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
        base: { factories: ['bankr'], laneSummary: { newPair: 1, volumeBurst: 1, smartWalletIn: 0, xTagged: 1 }, topSymbols: ['BNKR'], topCandidates: [{ symbol: 'BNKR', chain: 'base', address: '0x1111111111111111111111111111111111111111', urgency: 'immediate', score: 95, context: 'bankr', source: 'base', verdict: 'front-run', deployable: true, description: undefined, imageUrl: undefined }] },
        crosschain: { topSymbols: ['SOLA'], topCandidates: [{ symbol: 'SOLA', chain: 'solana', address: 'So11111111111111111111111111111111111111111', urgency: 'review', score: 88, source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined }] },
        copycat: { topSymbols: ['COPY'], topCandidates: [{ symbol: 'COPY', chain: 'solana', address: 'So22222222222222222222222222222222222222222', score: 72, rationale: 'exact image ready', source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined }] },
      },
      recentDecisions: [],
    }, {
      pendingAction: {
        command: 'deploy focus',
        source: 'chat',
        createdAt: Date.UTC(2026, 2, 30, 12, 0, 0),
      },
    })

    expect(output).toContain('PENDING ACTION')
    expect(output).toContain('deploy focus')
    expect(output).toContain('confirm')
    expect(output).toContain('cancel')
  })

  it('renders the selected focus candidate when a focus key is provided', () => {
    const output = renderControlPlaneScreen({
      generatedAt: Date.UTC(2026, 2, 30, 12, 0, 0),
      relay: {
        enabled: true,
        runtime: {
          enabled: true,
          status: 'healthy',
          lastAttemptAt: null,
          lastSuccessAt: null,
          lastError: null,
          lastLatencyMs: 12,
        },
      },
      telegram: {
        status: 'ready',
        lastError: null,
        lastStartedAt: null,
      },
      sources: {
        gmgn: { source: 'gmgn', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        farcaster: { source: 'farcaster', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        twitter: { source: 'twitter', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        base: { source: 'base', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
        zora: { source: 'zora', status: 'idle', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
      },
      agentControl: {
        initialized: true,
        agents: {
          screener: { enabled: true, intervalMs: 300_000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
          manager: { enabled: true, intervalMs: 1_800_000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
        },
      },
      wallet: {
        signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        signerPrivateKeyConfigured: false,
        canonicalWallet: '0x9999999999999999999999999999999999999999',
        tokenAdmin: '0x9999999999999999999999999999999999999999',
        feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        overrides: { feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      },
      deployPreferences: {
        signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        signerPrivateKeyConfigured: false,
        canonicalWallet: '0x9999999999999999999999999999999999999999',
        tokenAdmin: '0x9999999999999999999999999999999999999999',
        feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        deployment: {
          fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 8 },
          minEthReserve: 0.05,
          defaultMarketCapEth: 10,
          vanityAddress: false,
        },
        operations: {
          quietHoursEnabled: false,
          quietHoursStart: '22:00',
          quietHoursEnd: '06:00',
          morningBriefingEnabled: true,
          morningBriefingTime: '07:15',
          notificationLevel: 'warning',
        },
      },
      eventFeed: [],
      discovery: {
        base: {
          factories: ['bankr', 'clanker'],
          laneSummary: {
            newPair: 2,
            volumeBurst: 1,
            smartWalletIn: 1,
            xTagged: 1,
          },
          topSymbols: ['BNKR', 'CLAW'],
          topCandidates: [
            { symbol: 'BNKR', chain: 'base', address: '0x1111111111111111111111111111111111111111', urgency: 'immediate', score: 95, context: 'bankr', source: 'base', verdict: 'front-run', deployable: true, description: undefined, imageUrl: undefined },
            { symbol: 'CLAW', chain: 'base', address: '0x2222222222222222222222222222222222222222', urgency: 'review', score: 80, context: 'clanker', source: 'base', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
          ],
        },
        crosschain: {
          topSymbols: ['SOLA'],
          topCandidates: [
            { symbol: 'SOLA', chain: 'solana', address: 'So11111111111111111111111111111111111111111', urgency: 'review', score: 88, source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
          ],
        },
        copycat: {
          topSymbols: ['COPY'],
          topCandidates: [
            { symbol: 'COPY', chain: 'solana', address: 'So22222222222222222222222222222222222222222', score: 72, rationale: 'exact image ready', source: 'gmgn', verdict: 'watch', deployable: true, description: undefined, imageUrl: undefined },
          ],
        },
      },
      recentDecisions: [
        {
          id: 'decision-2',
          decision: 'reject',
          focusKey: 'copycat:0',
          lane: 'copycat',
          symbol: 'COPY',
          address: 'So22222222222222222222222222222222222222222',
          chain: 'solana',
          summary: 'rejected COPY',
          createdAt: Date.UTC(2026, 2, 30, 11, 59, 45),
        },
      ],
    }, {
      focusKey: 'copycat:0',
    })

    expect(output).toContain('COPY')
    expect(output).toContain('exact image ready')
    expect(output).toContain('copycat:0')
    expect(output).toContain('last decision')
    expect(output).toContain('reject')
  })
})
