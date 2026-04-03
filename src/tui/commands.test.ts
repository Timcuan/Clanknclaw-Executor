import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemSnapshot } from '../control/state/system-snapshot.js'

const {
  mockSetAgentControlAction,
  mockSetNotificationLevelAction,
  mockSetQuietHoursAction,
  mockSetMorningBriefingAction,
  mockDeployFocusedCandidateAction,
  mockBlacklistFocusedCandidateAction,
  mockRecordFocusedCandidateDecisionAction,
} = vi.hoisted(() => ({
  mockSetAgentControlAction: vi.fn().mockResolvedValue({ ok: true }),
  mockSetNotificationLevelAction: vi.fn().mockResolvedValue({ ok: true }),
  mockSetQuietHoursAction: vi.fn().mockResolvedValue({ ok: true }),
  mockSetMorningBriefingAction: vi.fn().mockResolvedValue({ ok: true }),
  mockDeployFocusedCandidateAction: vi.fn().mockResolvedValue({ ok: true, summary: 'deployed SOLA' }),
  mockBlacklistFocusedCandidateAction: vi.fn().mockResolvedValue({ ok: true, summary: 'blacklisted COPY' }),
  mockRecordFocusedCandidateDecisionAction: vi.fn().mockResolvedValue({ ok: true, summary: 'approved SOLA' }),
}))

vi.mock('../control/actions/admin.js', () => ({
  setAgentControlAction: mockSetAgentControlAction,
  setNotificationLevelAction: mockSetNotificationLevelAction,
  setQuietHoursAction: mockSetQuietHoursAction,
  setMorningBriefingAction: mockSetMorningBriefingAction,
}))

vi.mock('../control/actions/candidates.js', () => ({
  deployFocusedCandidateAction: mockDeployFocusedCandidateAction,
  blacklistFocusedCandidateAction: mockBlacklistFocusedCandidateAction,
  recordFocusedCandidateDecisionAction: mockRecordFocusedCandidateDecisionAction,
}))

const snapshot: SystemSnapshot = {
  generatedAt: 1,
  relay: { enabled: true, runtime: { enabled: true, status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null } },
  telegram: { status: 'ready', lastError: null, lastStartedAt: null },
  sources: {
    gmgn: { source: 'gmgn', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    dexscreener: { source: 'dexscreener', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    geckoterminal: { source: 'geckoterminal', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
    twitter: { source: 'twitter', status: 'healthy', lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, nextRetryAt: null },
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
    base: { factories: ['bankr'], laneSummary: { newPair: 1, volumeBurst: 1, smartWalletIn: 0, xTagged: 1 }, topSymbols: ['BNKR'], topCandidates: [{ symbol: 'BNKR', chain: 'base', address: '0x1111111111111111111111111111111111111111', urgency: 'immediate', score: 95, context: 'bankr', source: 'base', verdict: 'front-run', deployable: true }] },
    crosschain: { topSymbols: ['SOLA'], topCandidates: [{ symbol: 'SOLA', chain: 'solana', address: 'So11111111111111111111111111111111111111111', urgency: 'review', score: 88, source: 'gmgn', verdict: 'watch', deployable: true }] },
    copycat: { topSymbols: ['COPY'], topCandidates: [{ symbol: 'COPY', chain: 'solana', address: 'So22222222222222222222222222222222222222222', score: 72, rationale: 'exact image ready', source: 'gmgn', verdict: 'watch', deployable: true }] },
  },
  recentDecisions: [],
}

describe('executeOperatorCommand', () => {
  beforeEach(() => {
    mockSetAgentControlAction.mockClear()
    mockSetNotificationLevelAction.mockClear()
    mockSetQuietHoursAction.mockClear()
    mockSetMorningBriefingAction.mockClear()
    mockDeployFocusedCandidateAction.mockClear()
    mockBlacklistFocusedCandidateAction.mockClear()
    mockRecordFocusedCandidateDecisionAction.mockClear()
  })

  it('executes pause/resume/run/stop agent commands', async () => {
    const { executeOperatorCommand } = await import('./commands.js')

    await executeOperatorCommand('pause screener')
    await executeOperatorCommand('resume manager')
    await executeOperatorCommand('run all')
    await executeOperatorCommand('stop manager')

    expect(mockSetAgentControlAction).toHaveBeenNthCalledWith(1, { target: 'screener', action: 'pause' })
    expect(mockSetAgentControlAction).toHaveBeenNthCalledWith(2, { target: 'manager', action: 'resume' })
    expect(mockSetAgentControlAction).toHaveBeenNthCalledWith(3, { target: 'all', action: 'run_now' })
    expect(mockSetAgentControlAction).toHaveBeenNthCalledWith(4, { target: 'manager', action: 'stop' })
  })

  it('executes schedule and interval commands', async () => {
    const { executeOperatorCommand } = await import('./commands.js')

    await executeOperatorCommand('schedule start screener 10:30')
    await executeOperatorCommand('interval manager 15')

    expect(mockSetAgentControlAction).toHaveBeenNthCalledWith(1, {
      target: 'screener',
      action: 'schedule_start',
      at: '10:30',
    })
    expect(mockSetAgentControlAction).toHaveBeenNthCalledWith(2, {
      target: 'manager',
      action: 'set_interval',
      intervalMinutes: 15,
    })
  })

  it('executes operations policy commands', async () => {
    const { executeOperatorCommand } = await import('./commands.js')

    await executeOperatorCommand('quietnotif warning')
    await executeOperatorCommand('quiethours 22:00 06:00')
    await executeOperatorCommand('briefing 07:15')

    expect(mockSetNotificationLevelAction).toHaveBeenCalledWith('warning')
    expect(mockSetQuietHoursAction).toHaveBeenCalledWith({ enabled: true, start: '22:00', end: '06:00' })
    expect(mockSetMorningBriefingAction).toHaveBeenCalledWith({ enabled: true, time: '07:15' })
  })

  it('returns help text for help command and invalid input', async () => {
    const { executeOperatorCommand } = await import('./commands.js')

    const help = await executeOperatorCommand('help')
    const invalid = await executeOperatorCommand('nonsense')

    expect(help.summary).toContain('pause screener')
    expect(invalid.summary).toContain('Unknown command')
  })

  it('routes focused candidate deploy and blacklist commands through shared actions', async () => {
    const { executeOperatorCommand } = await import('./commands.js')

    await executeOperatorCommand('deploy focus', { snapshot, focusKey: 'crosschain:0' })
    await executeOperatorCommand('blacklist focus', { snapshot, focusKey: 'copycat:0' })

    expect(mockDeployFocusedCandidateAction).toHaveBeenCalledWith(snapshot, 'crosschain:0')
    expect(mockBlacklistFocusedCandidateAction).toHaveBeenCalledWith(snapshot, 'copycat:0')
  })

  it('routes focused candidate review decisions through shared actions', async () => {
    const { executeOperatorCommand } = await import('./commands.js')

    await executeOperatorCommand('approve focus', { snapshot, focusKey: 'crosschain:0' })
    await executeOperatorCommand('reject focus', { snapshot, focusKey: 'copycat:0' })
    await executeOperatorCommand('defer focus', { snapshot, focusKey: 'base:0' })

    expect(mockRecordFocusedCandidateDecisionAction).toHaveBeenNthCalledWith(1, snapshot, 'crosschain:0', 'approve')
    expect(mockRecordFocusedCandidateDecisionAction).toHaveBeenNthCalledWith(2, snapshot, 'copycat:0', 'reject')
    expect(mockRecordFocusedCandidateDecisionAction).toHaveBeenNthCalledWith(3, snapshot, 'base:0', 'defer')
  })

  it('classifies operator commands without confusing normal chat', async () => {
    const { isOperatorCommandInput } = await import('./commands.js')

    expect(isOperatorCommandInput('pause screener')).toBe(true)
    expect(isOperatorCommandInput('deploy focus')).toBe(true)
    expect(isOperatorCommandInput('approve focus')).toBe(true)
    expect(isOperatorCommandInput('what is the relay status?')).toBe(false)
  })
})
