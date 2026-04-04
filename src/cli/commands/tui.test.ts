import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockConsoleLog,
  mockBuildSystemSnapshot,
  mockRenderControlPlaneScreen,
  mockExecuteOperatorCommand,
  mockCreateTerminalCommandReader,
  mockHandleChatCommand,
  mockInferChatOperatorCommand,
} = vi.hoisted(() => ({
  mockConsoleLog: vi.spyOn(console, 'log').mockImplementation(() => {}),
  mockBuildSystemSnapshot: vi.fn().mockResolvedValue({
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
  }),
  mockRenderControlPlaneScreen: vi.fn(() => 'CONTROL PLANE'),
  mockExecuteOperatorCommand: vi.fn().mockResolvedValue({ ok: true, summary: 'pause screener' }),
  mockCreateTerminalCommandReader: vi.fn(),
  mockHandleChatCommand: vi.fn().mockResolvedValue({ role: 'assistant', content: 'Relay healthy.' }),
  mockInferChatOperatorCommand: vi.fn().mockReturnValue(null),
}))

vi.mock('../../control/state/system-snapshot.js', () => ({
  buildSystemSnapshot: mockBuildSystemSnapshot,
}))

vi.mock('../../tui/render.js', () => ({
  renderControlPlaneScreen: mockRenderControlPlaneScreen,
}))

vi.mock('../../tui/commands.js', () => ({
  executeOperatorCommand: mockExecuteOperatorCommand,
  isOperatorCommandInput: vi.fn((input: string) => input.startsWith('pause') || input.startsWith('resume') || input.startsWith('run') || input.startsWith('stop') || input.startsWith('schedule') || input.startsWith('interval') || input.startsWith('quietnotif') || input.startsWith('quiethours') || input.startsWith('briefing') || input.startsWith('help') || input.startsWith('approve') || input.startsWith('reject') || input.startsWith('defer') || input.startsWith('deploy') || input.startsWith('blacklist')),
  isHighRiskOperatorCommand: vi.fn((input: string) => input === 'deploy focus' || input === 'blacklist focus'),
}))

vi.mock('../../tui/input.js', () => ({
  createTerminalCommandReader: mockCreateTerminalCommandReader,
}))

vi.mock('../../tui/chat.js', () => ({
  handleChatCommand: mockHandleChatCommand,
  inferChatOperatorCommand: mockInferChatOperatorCommand,
}))

describe('tuiCli', () => {
  beforeEach(() => {
    mockConsoleLog.mockClear()
    mockBuildSystemSnapshot.mockClear()
    mockRenderControlPlaneScreen.mockClear()
    mockExecuteOperatorCommand.mockClear()
    mockCreateTerminalCommandReader.mockClear()
    mockHandleChatCommand.mockClear()
    mockInferChatOperatorCommand.mockClear()
    mockInferChatOperatorCommand.mockReturnValue(null)
  })

  it('prints json snapshot when json output is requested', async () => {
    const { tuiCli } = await import('./tui.js')

    await tuiCli({ json: true, once: true })

    const printed = JSON.parse(String(mockConsoleLog.mock.calls[0]?.[0])) as Record<string, unknown>
    expect(printed['relay']).toEqual(expect.objectContaining({ enabled: true }))
  })

  it('prints rendered control-plane screen in once mode', async () => {
    const { tuiCli } = await import('./tui.js')

    await tuiCli({ once: true })

    expect(mockRenderControlPlaneScreen).toHaveBeenCalledTimes(1)
    expect(mockConsoleLog).toHaveBeenCalledWith('CONTROL PLANE')
  })

  it('renders repeatedly in watch mode and clears between frames', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, maxIterations: 2 },
    )

    expect(mockBuildSystemSnapshot).toHaveBeenCalledTimes(2)
    expect(mockRenderControlPlaneScreen).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenCalledWith('\u001Bc')
    expect(sleep).toHaveBeenCalledWith(50)
  })

  it('executes one operator command during watch mode and passes feedback to renderer', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const readCommand = vi.fn().mockResolvedValueOnce('pause screener').mockResolvedValueOnce(null)

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, readCommand, maxIterations: 2 },
    )

    expect(mockExecuteOperatorCommand).toHaveBeenCalledWith(
      'pause screener',
      expect.objectContaining({ snapshot: expect.any(Object), focusKey: null }),
    )
    expect(mockRenderControlPlaneScreen).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        lastCommand: expect.objectContaining({
          summary: 'pause screener',
        }),
        commandHistory: ['pause screener'],
      }),
    )
  })

  it('uses terminal command reader by default in watch mode and cleans it up', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const dispose = vi.fn()
    const readCommand = vi.fn().mockResolvedValueOnce('q')
    mockCreateTerminalCommandReader.mockReturnValue({ readCommand, dispose })

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, maxIterations: 5 },
    )

    expect(mockCreateTerminalCommandReader).toHaveBeenCalledTimes(1)
    expect(mockExecuteOperatorCommand).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('routes non-command input to chat handler and passes chat messages to renderer', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const readCommand = vi.fn().mockResolvedValueOnce('what is the relay status?').mockResolvedValueOnce('q')

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, readCommand, maxIterations: 5 },
    )

    expect(mockHandleChatCommand).toHaveBeenCalledWith(
      'what is the relay status?',
      expect.any(Object),
      { focusKey: null },
    )
    expect(mockRenderControlPlaneScreen).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        chatMessages: expect.arrayContaining([
          expect.objectContaining({ role: 'user', content: 'what is the relay status?' }),
          expect.objectContaining({ role: 'assistant', content: 'Relay healthy.' }),
        ]),
      }),
    )
  })

  it('queues high-risk natural-language execution intent and executes only after confirm', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const readCommand = vi
      .fn()
      .mockResolvedValueOnce('please deploy the selected candidate')
      .mockResolvedValueOnce('confirm')
      .mockResolvedValueOnce('q')
    mockInferChatOperatorCommand.mockReturnValue('deploy focus')

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, readCommand, maxIterations: 5 },
    )

    expect(mockRenderControlPlaneScreen).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        pendingAction: expect.objectContaining({ command: 'deploy focus' }),
      }),
    )
    expect(mockExecuteOperatorCommand).toHaveBeenCalledWith(
      'deploy focus',
      expect.objectContaining({ snapshot: expect.any(Object), focusKey: null }),
    )
    expect(mockHandleChatCommand).not.toHaveBeenCalled()
    expect(mockRenderControlPlaneScreen).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        chatMessages: expect.arrayContaining([
          expect.objectContaining({ role: 'assistant', content: '[pending] deploy focus (type confirm or cancel)' }),
          expect.objectContaining({ role: 'assistant', content: '[executed] deploy focus' }),
        ]),
      }),
    )
  })

  it('updates local focus state when a focus command is entered', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const readCommand = vi.fn().mockResolvedValueOnce('focus copycat 1').mockResolvedValueOnce('q')

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, readCommand, maxIterations: 5 },
    )

    expect(mockExecuteOperatorCommand).not.toHaveBeenCalled()
    expect(mockRenderControlPlaneScreen).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        focusKey: 'copycat:0',
        lastCommand: expect.objectContaining({
          ok: true,
          summary: 'focus copycat #1',
        }),
      }),
    )
  })

  it('queues high-risk manual command and executes only after confirm', async () => {
    const { tuiCli } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const readCommand = vi.fn().mockResolvedValueOnce('deploy focus').mockResolvedValueOnce('confirm').mockResolvedValueOnce('q')

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, readCommand, maxIterations: 6 },
    )

    expect(mockRenderControlPlaneScreen).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        pendingAction: expect.objectContaining({ command: 'deploy focus', source: 'command' }),
      }),
    )
    expect(mockExecuteOperatorCommand).toHaveBeenCalledWith(
      'deploy focus',
      expect.objectContaining({ snapshot: expect.any(Object), focusKey: null }),
    )
  })

  it('expires pending high-risk action when confirmation times out', async () => {
    const { tuiCli, PENDING_ACTION_TTL_MS } = await import('./tui.js')
    const write = vi.fn()
    const sleep = vi.fn().mockResolvedValue(undefined)
    const readCommand = vi.fn().mockResolvedValueOnce('deploy focus').mockResolvedValueOnce(null).mockResolvedValueOnce('q')
    const now = vi
      .fn()
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(PENDING_ACTION_TTL_MS + 1)
      .mockReturnValue( PENDING_ACTION_TTL_MS + 1)

    await tuiCli(
      { watch: true, intervalMs: 50 },
      { write, sleep, readCommand, maxIterations: 6, now },
    )

    expect(mockExecuteOperatorCommand).not.toHaveBeenCalledWith(
      'deploy focus',
      expect.anything(),
    )
    expect(mockRenderControlPlaneScreen).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        pendingAction: null,
        lastCommand: expect.objectContaining({
          ok: false,
          summary: 'expired deploy focus',
        }),
      }),
    )
  })
})
