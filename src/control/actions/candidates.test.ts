import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemSnapshot } from '../state/system-snapshot.js'

const {
  mockBuildBaseFlowPayload,
  mockBuildCandidateBoard,
  mockBuildCopycatBoard,
  mockSelectWallet,
  mockResolveTokenMetadata,
  mockExecuteTool,
  mockGetCanonicalOurWallet,
  mockStateIsBlacklisted,
  mockStateIsDeployed,
  mockReadFile,
  mockWriteFile,
} = vi.hoisted(() => ({
  mockBuildBaseFlowPayload: vi.fn(),
  mockBuildCandidateBoard: vi.fn(),
  mockBuildCopycatBoard: vi.fn(),
  mockSelectWallet: vi.fn(),
  mockResolveTokenMetadata: vi.fn(),
  mockExecuteTool: vi.fn(),
  mockGetCanonicalOurWallet: vi.fn(() => '0x9999999999999999999999999999999999999999'),
  mockStateIsBlacklisted: vi.fn(),
  mockStateIsDeployed: vi.fn(),
  mockReadFile: vi.fn(),
  mockWriteFile: vi.fn(),
}))

vi.mock('../../tools/candidate-board.js', () => ({
  buildBaseFlowPayload: mockBuildBaseFlowPayload,
  buildCandidateBoard: mockBuildCandidateBoard,
  buildCopycatBoard: mockBuildCopycatBoard,
}))

vi.mock('../../tracked-wallets.js', () => ({
  trackedWallets: {
    selectWallet: mockSelectWallet,
  },
}))

vi.mock('../../metadata-resolver.js', () => ({
  resolveTokenMetadata: mockResolveTokenMetadata,
}))

vi.mock('../../tools/executor.js', () => ({
  executeTool: mockExecuteTool,
}))

vi.mock('../../wallet.js', () => ({
  getCanonicalOurWallet: mockGetCanonicalOurWallet,
}))

vi.mock('../../state.js', () => ({
  state: {
    isBlacklisted: mockStateIsBlacklisted,
    isDeployed: mockStateIsDeployed,
  },
}))

vi.mock('node:fs/promises', () => ({
  readFile: mockReadFile,
  writeFile: mockWriteFile,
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
}

describe('focused candidate actions', () => {
  beforeEach(() => {
    mockBuildBaseFlowPayload.mockReset()
    mockBuildCandidateBoard.mockReset()
    mockBuildCopycatBoard.mockReset()
    mockSelectWallet.mockReset()
    mockResolveTokenMetadata.mockReset()
    mockExecuteTool.mockReset()
    mockStateIsBlacklisted.mockReset()
    mockStateIsDeployed.mockReset()
    mockReadFile.mockReset()
    mockWriteFile.mockReset()

    mockBuildCandidateBoard.mockResolvedValue([
      {
        chain: 'solana',
        address: 'So11111111111111111111111111111111111111111',
        symbol: 'SOLA',
        name: 'Sola',
        volume1h: 12345,
        swaps1h: 55,
        holderCount: 100,
        marketCap: 200000,
        priceChange1h: 12,
        source: 'gmgn',
      },
    ])
    mockBuildCopycatBoard.mockResolvedValue([
      {
        chain: 'solana',
        address: 'So22222222222222222222222222222222222222222',
        symbol: 'COPY',
        name: 'Copy',
        volume1h: 54321,
        swaps1h: 77,
        holderCount: 200,
        marketCap: 300000,
        priceChange1h: 18,
        source: 'gmgn',
        copycatReady: true,
        copycatRationale: 'exact image ready',
      },
    ])
    mockBuildBaseFlowPayload.mockResolvedValue({
      generatedAt: 1,
      factories: ['bankr'],
      laneSummary: { newPair: 1, volumeBurst: 1, smartWalletIn: 0, xTagged: 1 },
      candidates: [
        {
          chain: 'base',
          address: '0x1111111111111111111111111111111111111111',
          symbol: 'BNKR',
          name: 'Bankr',
          volume1h: 1000,
          swaps1h: 10,
          holderCount: 10,
          marketCap: 10000,
          priceChange1h: 10,
          source: 'base',
        },
      ],
    })
    mockSelectWallet.mockResolvedValue({
      address: '0x3333333333333333333333333333333333333333',
      label: 'alpha',
      category: 'sol_influencer',
      tags: ['sol'],
      lastUsed: 0,
      usageCount: 0,
    })
    mockResolveTokenMetadata.mockResolvedValue({
      chain: 'solana',
      address: 'So11111111111111111111111111111111111111111',
      symbol: 'SOLA',
      name: 'Sola',
      volume1h: 12345,
      swaps1h: 55,
      holderCount: 100,
      marketCap: 200000,
      priceChange1h: 12,
      source: 'gmgn',
      description: 'Sola description',
      imageUrl: 'https://img.example/sola.png',
      socialLinks: { twitter: 'https://x.com/sola' },
    })
    mockExecuteTool.mockResolvedValue({ address: '0xbase', txHash: '0xhash' })
    mockStateIsBlacklisted.mockResolvedValue(false)
    mockStateIsDeployed.mockResolvedValue(false)
    mockReadFile.mockResolvedValue('[]')
    mockWriteFile.mockResolvedValue(undefined)
  })

  it('deploys the focused cross-chain candidate through the existing deploy tool', async () => {
    const { deployFocusedCandidateAction } = await import('./candidates.js')

    const result = await deployFocusedCandidateAction(snapshot, 'crosschain:0')

    expect(mockExecuteTool).toHaveBeenCalledWith('deploy_token', expect.objectContaining({
      symbol: 'SOLA',
      sourceTokenAddress: 'So11111111111111111111111111111111111111111',
      sourceChain: 'solana',
      trackedWalletLabel: 'alpha',
      triggerSignal: 'operator_focus_crosschain',
    }))
    expect(result).toEqual(expect.objectContaining({
      summary: expect.stringContaining('SOLA'),
    }))
  })

  it('blacklists the focused candidate address', async () => {
    const { blacklistFocusedCandidateAction } = await import('./candidates.js')

    const result = await blacklistFocusedCandidateAction(snapshot, 'copycat:0')

    expect(mockWriteFile).toHaveBeenCalledWith(
      'data/token-blacklist.json',
      expect.stringContaining('so22222222222222222222222222222222222222222'),
    )
    expect(result.summary).toContain('COPY')
  })

  it('rejects deploying a base-native focused candidate through cross-chain deploy path', async () => {
    const { deployFocusedCandidateAction } = await import('./candidates.js')

    await expect(deployFocusedCandidateAction(snapshot, 'base:0')).rejects.toThrow(
      'Base-native focused candidates cannot be deployed through cross-chain replication',
    )
  })
})
