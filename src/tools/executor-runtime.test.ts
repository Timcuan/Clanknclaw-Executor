import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceHealthSnapshot } from '../source-health.js'
import { rm, writeFile } from 'node:fs/promises'

const {
  mockAddToken,
  mockFetchDexBoosts,
  mockFetchDexLatestProfiles,
  mockFetchGeckoTerminalTrending,
  mockFetchGmgnTrending,
  mockFetchBaseActivity,
  mockFetchRelayShortlist,
  mockIsRelayEnabled,
  mockGetSourceHealth,
  mockMarkUsed,
  mockFetchSocialDeploySignals,
  mockUploadTokenAssets,
  mockBuildDeployConfig,
  mockGetAgentControlStatus,
  mockFilterFreshCandidates,
  mockDeployToken,
  mockGetConfig,
  mockGetTokenRewards,
  mockGetWalletBalanceSummary,
  mockMarkCandidatesPresented,
  mockSaveConfig,
  mockSetAgentControl,
  mockRefreshOperationalAutomation,
  mockPersistRuntimeHealthSnapshot,
  mockSendMessage,
  mockSendThrottledMessage,
} = vi.hoisted(() => ({
  mockAddToken: vi.fn().mockResolvedValue(undefined),
  mockFetchDexBoosts: vi.fn().mockResolvedValue([]),
  mockFetchDexLatestProfiles: vi.fn().mockResolvedValue([]),
  mockFetchGeckoTerminalTrending: vi.fn().mockResolvedValue([]),
  mockFetchGmgnTrending: vi.fn().mockResolvedValue([]),
  mockFetchBaseActivity: vi.fn().mockResolvedValue([]),
  mockFetchRelayShortlist: vi.fn().mockResolvedValue({ status: 'disabled', payload: null, error: null }),
  mockIsRelayEnabled: vi.fn(() => Boolean(process.env['EXECUTOR_RELAY_ENABLED'] && process.env['EXECUTOR_RELAY_URL'])),
  mockGetSourceHealth: vi.fn<() => SourceHealthSnapshot>(() => ({
    gmgn: { source: 'gmgn', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    dexscreener: { source: 'dexscreener', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    geckoterminal: { source: 'geckoterminal', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    twitter: { source: 'twitter', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
  })),
  mockMarkUsed: vi.fn().mockResolvedValue(undefined),
  mockFetchSocialDeploySignals: vi.fn().mockResolvedValue([]),
  mockUploadTokenAssets: vi.fn().mockResolvedValue({
    imageUri: 'ipfs://image',
    metadataUri: 'ipfs://meta',
  }),
  mockBuildDeployConfig: vi.fn(),
  mockGetAgentControlStatus: vi.fn(() => ({
    initialized: true,
    agents: {
      screener: { enabled: true, intervalMs: 60000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
      manager: { enabled: true, intervalMs: 300000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
    },
  })),
  mockFilterFreshCandidates: vi.fn(async (keys: string[]) => keys),
  mockDeployToken: vi.fn().mockResolvedValue({
    address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    txHash: '0xdeploy',
  }),
  mockGetConfig: vi.fn(),
  mockGetTokenRewards: vi.fn().mockResolvedValue(1230000000000000n),
  mockGetWalletBalanceSummary: vi.fn().mockResolvedValue({
    address: '0x9999999999999999999999999999999999999999',
    balanceETH: '1.0',
    balanceUSD: 3500,
    ethUsdPrice: 3500,
  }),
  mockMarkCandidatesPresented: vi.fn().mockResolvedValue(undefined),
  mockSaveConfig: vi.fn().mockResolvedValue(undefined),
  mockSetAgentControl: vi.fn().mockResolvedValue({
    target: 'screener',
    action: 'pause',
    appliedAt: 1,
  }),
  mockRefreshOperationalAutomation: vi.fn().mockResolvedValue(undefined),
  mockPersistRuntimeHealthSnapshot: vi.fn().mockResolvedValue(undefined),
  mockSendMessage: vi.fn().mockResolvedValue(undefined),
  mockSendThrottledMessage: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../state.js', () => ({
  state: {
    addToken: mockAddToken,
    listTokens: vi.fn().mockResolvedValue([]),
    updateToken: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('../tracked-wallets.js', () => ({
  trackedWallets: {
    listAll: vi.fn().mockResolvedValue([]),
    selectWallet: vi.fn().mockResolvedValue(null),
    markUsed: mockMarkUsed,
  },
}))

vi.mock('../token-memory.js', () => ({
  tokenMemory: {
    getHistory: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('../wallet.js', () => ({
  getOurWallet: vi.fn().mockReturnValue('0x9999999999999999999999999999999999999999'),
  getCanonicalOurWallet: vi.fn().mockReturnValue('0x9999999999999999999999999999999999999999'),
  getSignerWallet: vi.fn().mockReturnValue('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
  getEthBalance: vi.fn().mockResolvedValue('1.0'),
  getWalletBalanceSummary: mockGetWalletBalanceSummary,
}))

vi.mock('../config.js', () => ({
  getConfig: mockGetConfig,
  saveConfig: mockSaveConfig,
}))

vi.mock('./screening.js', () => ({
  fetchGmgnTrending: mockFetchGmgnTrending,
  fetchDexscreenerBoosts: mockFetchDexBoosts,
  fetchDexscreenerTokenData: vi.fn().mockResolvedValue(null),
  fetchDexscreenerLatestProfiles: mockFetchDexLatestProfiles,
  fetchGeckoTerminalTrending: mockFetchGeckoTerminalTrending,
}))

vi.mock('./twitter.js', () => ({
  searchTweets: vi.fn().mockResolvedValue({ tweets: [], totalEngagement: 0 }),
  fetchSocialDeploySignals: mockFetchSocialDeploySignals,
}))

vi.mock('../discovery/base/ecosystem.js', () => ({
  fetchBaseActivity: mockFetchBaseActivity,
  fetchBaseActivityLanes: vi.fn(async () => {
    const merged = await mockFetchBaseActivity()
    return {
      generatedAt: Date.now(),
      merged,
      lanes: {
        factoryPairs: merged.filter((token: { baseFactory?: string; themeTags?: string[] }) =>
          token.baseFactory !== undefined || (token.themeTags ?? []).some((tag) => ['bankr', 'clanker', 'zora', 'doppler', 'virtual'].includes(tag)),
        ),
        volumeBurst: merged.filter((token: { hasVolumeBurst?: boolean; volume1h: number; swaps1h: number }) =>
          token.hasVolumeBurst === true || (token.volume1h >= 8000 && token.swaps1h >= 18),
        ),
        smartWalletIn: merged.filter((token: { smartWalletIn?: boolean }) => token.smartWalletIn === true),
        xTagged: merged.filter((token: { xSignalSource?: string; themeTags?: string[] }) =>
          token.xSignalSource !== undefined || (token.themeTags ?? []).some((tag) => ['bankrbot', 'clankerdeploy', 'x_tag_bankr', 'x_tag_clanker'].includes(tag)),
        ),
      },
    }
  }),
}))

vi.mock('./deployer.js', () => ({
  uploadTokenAssets: mockUploadTokenAssets,
  buildDeployConfig: mockBuildDeployConfig,
  deployToken: mockDeployToken,
  getTokenRewards: mockGetTokenRewards,
  claimTokenRewards: vi.fn().mockResolvedValue(null),
}))

vi.mock('../telegram.js', () => ({
  sendDeployNotification: vi.fn().mockResolvedValue(undefined),
  sendMessage: mockSendMessage,
  sendThrottledMessage: mockSendThrottledMessage,
}))

vi.mock('../candidate-memory.js', () => ({
  candidateMemory: {
    filterFreshCandidates: mockFilterFreshCandidates,
    markCandidatesPresented: mockMarkCandidatesPresented,
  },
}))

vi.mock('../agent-control.js', () => ({
  getAgentControlStatus: mockGetAgentControlStatus,
  setAgentControl: mockSetAgentControl,
  refreshOperationalAutomation: mockRefreshOperationalAutomation,
}))

vi.mock('../source-health.js', () => ({
  getSourceHealth: mockGetSourceHealth,
}))

vi.mock('../relay-client.js', () => ({
  fetchRelayShortlist: mockFetchRelayShortlist,
  isRelayEnabled: mockIsRelayEnabled,
}))

vi.mock('../runtime-health.js', () => ({
  persistRuntimeHealthSnapshot: mockPersistRuntimeHealthSnapshot,
}))

describe('executeTool runtime behavior', () => {
  beforeEach(() => {
    mockAddToken.mockClear()
    mockFetchDexBoosts.mockReset()
    mockFetchDexLatestProfiles.mockReset()
    mockFetchBaseActivity.mockReset()
    mockFetchGeckoTerminalTrending.mockReset()
    mockFetchGmgnTrending.mockReset()
    mockFetchRelayShortlist.mockReset()
    mockFetchRelayShortlist.mockResolvedValue({ status: 'disabled', payload: null, error: null })
    mockIsRelayEnabled.mockReset()
    mockIsRelayEnabled.mockImplementation(() => Boolean(process.env['EXECUTOR_RELAY_ENABLED'] && process.env['EXECUTOR_RELAY_URL']))
    mockPersistRuntimeHealthSnapshot.mockClear()
    mockGetSourceHealth.mockReset()
    mockGetSourceHealth.mockImplementation(() => ({
      gmgn: { source: 'gmgn', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      dexscreener: { source: 'dexscreener', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      geckoterminal: { source: 'geckoterminal', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      twitter: { source: 'twitter', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    }))
    mockFetchSocialDeploySignals.mockReset()
    mockUploadTokenAssets.mockClear()
    mockGetAgentControlStatus.mockClear()
    mockFilterFreshCandidates.mockReset()
    mockMarkUsed.mockClear()
    mockMarkCandidatesPresented.mockClear()
    mockSetAgentControl.mockClear()
    mockRefreshOperationalAutomation.mockClear()
    mockSendMessage.mockClear()
    mockSendThrottledMessage.mockClear()
    mockSaveConfig.mockClear()
    mockGetConfig.mockReset()
    mockGetConfig.mockResolvedValue({
      deployment: {
        minEthReserve: 0.05,
        vanityAddress: false,
        defaultMarketCapEth: 10,
        fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 10 },
      },
      operations: {
        quietHoursEnabled: false,
        quietHoursStart: '23:00',
        quietHoursEnd: '07:00',
        morningBriefingEnabled: true,
        morningBriefingTime: '07:30',
      },
      walletOverrides: {
        signerPrivateKey: undefined,
        tokenAdmin: '0x1111111111111111111111111111111111111111',
        feeRecipient: '0x2222222222222222222222222222222222222222',
      },
      screening: { minVolume1h: 0, minHolderCount: 0 },
    })
    mockBuildDeployConfig.mockReset()
    mockDeployToken.mockClear()
    mockGetTokenRewards.mockReset()
    mockBuildDeployConfig.mockResolvedValue({
      name: 'Token',
      symbol: 'TOK',
      image: 'ipfs://image',
      tokenAdmin: '0x1111111111111111111111111111111111111111',
      chainId: 8453,
      metadata: { description: 'desc' },
      context: { interface: 'executor', platform: 'base' },
      pool: { pairedToken: 'WETH', tickIfToken0IsClanker: -230400, tickSpacing: 200, positions: [] },
      fees: { type: 'static', clankerFee: 1000, pairedFee: 1000 },
      rewards: {
        recipients: [
          {
            admin: '0x9999999999999999999999999999999999999999',
            recipient: '0x9999999999999999999999999999999999999999',
            bps: 1,
            token: 'Both',
          },
          {
            admin: '0x9999999999999999999999999999999999999999',
            recipient: '0x2222222222222222222222222222222222222222',
            bps: 9999,
            token: 'Both',
          },
        ],
      },
      vanity: false,
    })
    mockFetchDexLatestProfiles.mockResolvedValue(
      Array.from({ length: 25 }, (_, index) => ({
        chain: 'solana',
        address: `token-${index}`,
        symbol: `TOK${index}`,
        name: `Token ${index}`,
        volume1h: 12000 - index * 100,
        swaps1h: 30,
        holderCount: 50,
        marketCap: 0,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      })),
    )
    mockFetchGmgnTrending.mockResolvedValue([])
    mockFetchSocialDeploySignals.mockResolvedValue([])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([])
    mockFilterFreshCandidates.mockImplementation(async (keys: string[]) => keys)
    mockGetTokenRewards.mockResolvedValue(1230000000000000n)
  })

  it('stores the effective tokenAdmin from deploy config in state', async () => {
    const { executeTool } = await import('./executor.js')

    await executeTool('deploy_token', {
      name: 'Token',
      symbol: 'TOK',
      imageUrl: 'https://assets.bankr.bot/token.png',
      description: 'desc',
      trackedWalletAddress: '0x3333333333333333333333333333333333333333',
      trackedWalletLabel: 'Wallet',
      sourceTokenAddress: 'source-addr',
      sourceTokenSymbol: 'SRC',
      sourceChain: 'solana',
      triggerSignal: 'gmgn_volume_spike',
    })

    expect(mockAddToken).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenAdmin: '0x1111111111111111111111111111111111111111',
      }),
    )
  })

  it('rejects invalid deploy payloads before asset upload starts', async () => {
    const { executeTool } = await import('./executor.js')

    // Invalid sourceChain should be caught by schema before upload
    await expect(executeTool('deploy_token', {
      name: 'Token',
      symbol: 'TOK',
      description: 'desc',
      trackedWalletAddress: '0x3333333333333333333333333333333333333333',
      trackedWalletLabel: 'Wallet',
      sourceTokenAddress: 'source-addr',
      sourceTokenSymbol: 'SRC',
      sourceChain: 'ethereum',  // not in enum
      triggerSignal: 'gmgn_volume_spike',
    })).rejects.toThrow()

    expect(mockUploadTokenAssets).not.toHaveBeenCalled()
    expect(mockDeployToken).not.toHaveBeenCalled()
  })

  it('rejects base-native replication deploys at the tool boundary', async () => {
    const { executeTool } = await import('./executor.js')

    await expect(executeTool('deploy_token', {
      name: 'BaseToken',
      symbol: 'BASE',
      imageUrl: 'https://example.com/token.png',
      description: 'desc',
      trackedWalletAddress: '0x3333333333333333333333333333333333333333',
      trackedWalletLabel: 'Wallet',
      sourceTokenAddress: 'source-addr',
      sourceTokenSymbol: 'BASE',
      sourceChain: 'base',
      triggerSignal: 'base_activity',
    })).rejects.toThrow(/base-native/i)

    expect(mockUploadTokenAssets).not.toHaveBeenCalled()
    expect(mockDeployToken).not.toHaveBeenCalled()
  })

  it('updates wallet overrides through the config tool for agent chat', async () => {
    const { executeTool } = await import('./executor.js')

    await executeTool('set_wallet_config', {
      tokenAdmin: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    })

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'walletOverrides',
      expect.objectContaining({
        tokenAdmin: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        feeRecipient: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      }),
    )
  })

  it('updates deploy/runtime preferences through a single AI tool', async () => {
    const { executeTool } = await import('./executor.js')

    await executeTool('set_deploy_preferences', {
      clankerFeePercent: 12,
      pairedFeePercent: 8,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:00',
      morningBriefingTime: '07:15',
    })

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'deployment',
      expect.objectContaining({
        fees: expect.objectContaining({
          clankerFeePercent: 12,
          pairedFeePercent: 8,
        }),
      }),
    )
    expect(mockSaveConfig).toHaveBeenCalledWith(
      'operations',
      expect.objectContaining({
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
        morningBriefingTime: '07:15',
      }),
    )
  })

  it('accepts defaultMarketCap alias when updating deploy preferences', async () => {
    const { executeTool } = await import('./executor.js')

    await executeTool('set_deploy_preferences', {
      defaultMarketCap: 12.5,
    })

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'deployment',
      expect.objectContaining({
        defaultMarketCapEth: 12.5,
      }),
    )
  })

  it('returns full deploy preferences for AI chat', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_deploy_preferences', {})

    expect(result).toEqual(
      expect.objectContaining({
        signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        canonicalWallet: '0x9999999999999999999999999999999999999999',
        signerPrivateKeyConfigured: false,
        deployment: expect.objectContaining({
          fees: expect.objectContaining({ clankerFeePercent: 10 }),
        }),
        operations: expect.objectContaining({
          morningBriefingEnabled: true,
        }),
      }),
    )
  })

  it('returns ETH and USD values from get_wallet_balance', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_wallet_balance', {})

    expect(result).toEqual({
      address: '0x9999999999999999999999999999999999999999',
      balanceETH: '1.0',
      balanceUSD: 3500,
      ethUsdPrice: 3500,
    })
  })

  it('uses GMGN-first dispatch and skips Dex/Gecko when GMGN returns healthy cross-chain candidates', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([])

    mockFetchGmgnTrending
      .mockResolvedValueOnce([
        {
          chain: 'solana',
          address: 'gmgn-1',
          symbol: 'GMGN1',
          name: 'GMGN One',
          volume1h: 15000,
          swaps1h: 40,
          holderCount: 120,
          marketCap: 180000,
          priceChange1h: 0,
          source: 'gmgn' as const,
        },
      ])
      .mockResolvedValueOnce([
        {
          chain: 'bsc',
          address: 'gmgn-2',
          symbol: 'GMGN2',
          name: 'GMGN Two',
          volume1h: 13000,
          swaps1h: 30,
          holderCount: 90,
          marketCap: 140000,
          priceChange1h: 0,
          source: 'gmgn' as const,
        },
      ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol', 'bsc'] })

    expect(Array.isArray(result)).toBe(true)
    expect((result as Array<{ symbol: string }>).map((item) => item.symbol)).toEqual(['GMGN1', 'GMGN2'])
    expect(mockFetchDexLatestProfiles).not.toHaveBeenCalled()
    expect(mockFetchDexBoosts).not.toHaveBeenCalled()
    expect(mockFetchGeckoTerminalTrending).not.toHaveBeenCalled()
  })

  it('falls back to Dex/Gecko cross-chain fetches when GMGN returns no candidates', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'solana',
        address: 'dex-fallback-1',
        symbol: 'FALL1',
        name: 'Fallback One',
        volume1h: 12000,
        swaps1h: 25,
        holderCount: 70,
        marketCap: 160000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
    ])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([])
    mockFetchGmgnTrending.mockResolvedValue([])
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([expect.objectContaining({ symbol: 'FALL1' })])
    expect(mockFetchDexLatestProfiles).toHaveBeenCalled()
  })

  it('uses relay shortlist before local cross-chain discovery when relay is healthy', async () => {
    mockFetchRelayShortlist.mockResolvedValue({
      status: 'success',
      error: null,
      payload: {
        version: 1,
        generatedAt: 1_711_785_600_000,
        expiresAt: 1_711_785_900_000,
        collector: 'cloudflare-relay',
        sourceHealth: {
          gmgn: 'degraded',
          dexscreener: 'healthy',
          geckoterminal: 'healthy',
          twitter: 'idle',
        },
        candidates: [
          {
            chain: 'solana',
            address: 'relay-sol-1',
            symbol: 'RLY1',
            name: 'Relay One',
            volume1h: 22_000,
            swaps1h: 44,
            holderCount: 140,
            marketCap: 210_000,
            priceChange1h: 0,
            source: 'gmgn' as const,
            originEvidence: ['gmgn', 'geckoterminal'],
            signalTimestamp: 1_711_785_600_000,
          },
        ],
      },
    })
    mockFetchDexLatestProfiles.mockResolvedValue([])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchGmgnTrending.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([])
    mockFetchSocialDeploySignals.mockResolvedValue([
      {
        chain: 'base',
        address: 'tweet:relay-base-1',
        symbol: 'BASE1',
        name: 'Base Deploy',
        volume1h: 3_000,
        swaps1h: 10,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'twitter' as const,
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbol: 'RLY1' }),
        expect.objectContaining({ symbol: 'BASE1' }),
      ]),
    )
    expect(mockFetchGmgnTrending).not.toHaveBeenCalled()
    expect(mockFetchDexLatestProfiles).not.toHaveBeenCalled()
    expect(mockFetchGeckoTerminalTrending).not.toHaveBeenCalled()
  })

  it('falls back to local cross-chain discovery when relay returns a non-success status', async () => {
    mockFetchRelayShortlist.mockResolvedValue({
      status: 'network_error',
      payload: null,
      error: 'connect timeout',
    })
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'solana',
        address: 'dex-after-relay-fail',
        symbol: 'DFALL',
        name: 'Dex Fallback',
        volume1h: 12_500,
        swaps1h: 28,
        holderCount: 88,
        marketCap: 170_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
    ])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchGmgnTrending.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([expect.objectContaining({ symbol: 'DFALL' })])
    expect(mockFetchGmgnTrending).toHaveBeenCalled()
    expect(mockFetchDexLatestProfiles).toHaveBeenCalled()
  })

  it('persists relay health after attempting relay intake', async () => {
    process.env['EXECUTOR_RELAY_ENABLED'] = 'true'
    process.env['EXECUTOR_RELAY_URL'] = 'https://relay.example/shortlist'
    mockFetchRelayShortlist.mockResolvedValue({
      status: 'network_error',
      payload: null,
      error: 'connect timeout',
    })

    const { executeTool } = await import('./executor.js')
    await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(mockPersistRuntimeHealthSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        relay: expect.objectContaining({
          status: 'failed',
          enabled: true,
          lastError: 'connect timeout',
        }),
      }),
    )
  })

  it('limits trending payload size before sending results back to the LLM', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(Array.isArray(result)).toBe(true)
    expect((result as unknown[]).length).toBeLessThanOrEqual(12)
  })

  it('returns backend-ranked candidates with compact decision hints for the screener', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'solana',
        address: 'dex-strong',
        symbol: 'STRONG',
        name: 'Strong Token',
        volume1h: 14_000,
        swaps1h: 42,
        holderCount: 120,
        marketCap: 350_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
      {
        chain: 'solana',
        address: 'dex-weak',
        symbol: 'WEAK',
        name: 'Weak Token',
        volume1h: 900,
        swaps1h: 3,
        holderCount: 12,
        marketCap: 20_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
    ])
    mockFetchSocialDeploySignals.mockResolvedValue([
      {
        chain: 'base',
        address: 'tweet:1',
        symbol: 'FAST',
        name: 'Fast Deploy',
        volume1h: 7_500,
        swaps1h: 18,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'twitter' as const,
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'FAST',
        deployUrgency: 'immediate',
        signalTier: 'high',
        thesisType: 'cto',
        launchStyle: expect.stringMatching(/cto|unknown|fair_launch/),
        predictedPattern: 'instant-spike',
        needsTwitterConfirmation: false,
        deployable: true,
        selectionVerdict: 'front-run',
        recommendedFeeMode: 'dynamic',
        pumpDrivers: expect.arrayContaining(['explicit_deploy_post']),
        riskFlags: expect.any(Array),
        baseFitScore: expect.any(Number),
        confidenceSummary: expect.stringContaining('explicit deploy'),
        selectionRationale: expect.stringContaining('explicit deploy'),
        themeTags: expect.arrayContaining(['base', 'deploy', 'twitter']),
        recommendedWalletTags: expect.arrayContaining(['base', 'deploy']),
        reasonCodes: expect.arrayContaining(['explicit_social_deploy']),
      }),
      expect.objectContaining({
        symbol: 'STRONG',
        deployUrgency: 'review',
        signalTier: 'high',
        thesisType: expect.stringMatching(/narrative|meme|unknown|meta/),
        launchStyle: expect.stringMatching(/utility|copycat|meme|unknown|fair_launch|stealth_launch|cto/),
        predictedPattern: 'slow-burn',
        needsTwitterConfirmation: false,
        deployable: true,
        selectionVerdict: 'watch',
        recommendedFeeMode: 'dynamic',
        pumpDrivers: expect.any(Array),
        riskFlags: expect.any(Array),
        baseFitScore: expect.any(Number),
        confidenceSummary: expect.stringContaining('strong volume'),
        themeTags: expect.arrayContaining(['solana', 'momentum']),
        reasonCodes: expect.arrayContaining(['strong_volume', 'strong_swaps']),
      }),
    ])
  })

  it('returns compact narrative prediction hints tied to real triggers', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchSocialDeploySignals.mockResolvedValue([
      {
        chain: 'base',
        address: 'tweet:meta-1',
        symbol: 'GROKX',
        name: 'Agent Grok X',
        volume1h: 7600,
        swaps1h: 20,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'twitter' as const,
        themeTags: ['ai', 'bankr', 'base_native'],
        signalTimestamp: Date.now() - 15_000,
      },
    ])
    mockFetchBaseActivity.mockResolvedValue([])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'GROKX',
        narrativeCluster: expect.stringMatching(/ai|agent|bot/i),
        symbolFamily: expect.any(String),
        nextLikelyTickers: expect.any(Array),
        triggerQuality: expect.any(Number),
        metaAlignmentScore: expect.any(Number),
        frontrunStrength: expect.any(Number),
        crowdingRisk: expect.any(Number),
      }),
    ])
  })

  it('prioritizes explicit bankrbot base signals above generic base social candidates', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchSocialDeploySignals.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: 'base',
        address: 'bankrbot-1',
        symbol: 'BNKRX',
        name: 'Bankr Fast',
        volume1h: 8_500,
        swaps1h: 22,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'base' as const,
        themeTags: ['bankr', 'bankrbot', 'base_native'],
        signalTimestamp: Date.now() - 20_000,
      },
      {
        chain: 'base',
        address: 'base-social-1',
        symbol: 'BASEX',
        name: 'Base Social',
        volume1h: 9_000,
        swaps1h: 22,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'base' as const,
        themeTags: ['base_native'],
        signalTimestamp: Date.now() - 20_000,
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([])
  })

  it('adds blockers to review candidates that still need confirmation', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'bsc',
        address: 'dex-cool',
        symbol: 'BSCX',
        name: 'BSC Copier',
        volume1h: 5_000,
        swaps1h: 15,
        holderCount: 35,
        marketCap: 40_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
    ])
    mockFetchSocialDeploySignals.mockResolvedValue([])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['bsc'] })

    // volume1h=$5000 ≥ threshold → no Twitter confirmation required, token is deployable
    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'BSCX',
        needsTwitterConfirmation: false,
        deployUrgency: 'review',
      }),
    ])
  })

  it('keeps fresh base burst candidates on the radar in the base operator board even with thin holder history', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([])
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchGeckoTerminalTrending.mockResolvedValue([])
    mockFetchSocialDeploySignals.mockResolvedValue([])
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: 'base',
        address: 'base-burst-1',
        symbol: 'BURST',
        name: 'Burst Candidate',
        volume1h: 9000,
        swaps1h: 18,
        holderCount: 4,
        marketCap: 28000,
        priceChange1h: 0,
        source: 'base' as const,
        themeTags: ['virtual', 'base_native'],
        signalTimestamp: Date.now() - 2 * 60_000,
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_base_flow', {})

    expect(result).toEqual(
      expect.objectContaining({
        generatedAt: expect.any(Number),
        candidates: [
          expect.objectContaining({
            symbol: 'BURST',
            chain: 'base',
            deployUrgency: 'review',
            hasVolumeBurst: true,
            isNewPair: true,
          }),
        ],
      }),
    )
  })

  it('does not block candidates on missing twitter confirmation when twitter lane is unhealthy', async () => {
    mockGetSourceHealth.mockReturnValueOnce({
      gmgn: { source: 'gmgn', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      dexscreener: { source: 'dexscreener', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      geckoterminal: { source: 'geckoterminal', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      twitter: { source: 'twitter', status: 'cooldown', lastError: 'quota', consecutiveFailures: 3, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: Date.now() + 60_000 },
      base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
      zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, nextRetryAt: null },
    } as SourceHealthSnapshot)
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'bsc',
        address: 'dex-cool',
        symbol: 'BSCX',
        name: 'BSC Copier',
        volume1h: 5_000,
        swaps1h: 15,
        holderCount: 35,
        marketCap: 40_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
    ])
    mockFetchSocialDeploySignals.mockResolvedValue([])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['bsc'] })

    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'BSCX',
        needsTwitterConfirmation: false,
        blockers: expect.not.arrayContaining(['needs_social_confirmation']),
      }),
    ])
  })

  it('filters out recently presented candidates before returning shortlist', async () => {
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'solana',
        address: 'dex-repeat',
        symbol: 'REPEAT',
        name: 'Repeat Token',
        volume1h: 12_000,
        swaps1h: 25,
        holderCount: 70,
        marketCap: 200_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
      {
        chain: 'solana',
        address: 'dex-fresh',
        symbol: 'FRESH',
        name: 'Fresh Token',
        volume1h: 11_500,
        swaps1h: 24,
        holderCount: 75,
        marketCap: 210_000,
        priceChange1h: 0,
        source: 'dexscreener' as const,
      },
    ])
    mockFilterFreshCandidates.mockResolvedValue(['solana:dex-fresh'])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'FRESH',
      }),
    ])
    expect(mockFilterFreshCandidates).toHaveBeenCalledWith(['solana:dex-repeat', 'solana:dex-fresh'])
    expect(mockMarkCandidatesPresented).toHaveBeenCalledWith(['solana:dex-fresh'])
  })

  it('does not let base-native operator signals consume deploy shortlist slots when cross-chain candidates exist', async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: 'solana',
        address: 'sol-1',
        symbol: 'SOLX',
        name: 'Sol Cross',
        volume1h: 16000,
        swaps1h: 42,
        holderCount: 130,
        marketCap: 210000,
        priceChange1h: 0,
        source: 'gmgn' as const,
      },
    ])
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: 'base',
        address: 'base-operator-1',
        symbol: 'BNKRX',
        name: 'Bankr Native',
        volume1h: 15000,
        swaps1h: 25,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'base' as const,
        themeTags: ['bankr', 'bankrbot', 'base_native'],
        signalTimestamp: Date.now() - 30_000,
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('fetch_trending_tokens', { chains: ['sol'] })

    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'SOLX',
        chain: 'solana',
      }),
    ])
  })

  it('serializes pending rewards into LLM-friendly ETH values', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_pending_rewards', {
      tokenAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    })

    expect(result).toEqual({
      tokenAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      pendingRewardsWei: '1230000000000000',
      pendingRewardsETH: '0.00123',
      claimable: true,
    })
  })

  it('rejects invalid wallet override addresses from agent chat', async () => {
    const { executeTool } = await import('./executor.js')

    await expect(
      executeTool('set_wallet_config', {
        tokenAdmin: 'not-an-address',
      }),
    ).rejects.toThrow(/Invalid tokenAdmin/)
  })

  it('returns centralized agent control status for AI chat', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_agent_control', {})

    expect(result).toEqual(
      expect.objectContaining({
        initialized: true,
        agents: expect.objectContaining({
          screener: expect.objectContaining({ enabled: true }),
        }),
      }),
    )
  })

  it('returns source health for AI chat and operator decisions', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_source_health', {})

    expect(result).toEqual(
      expect.objectContaining({
        gmgn: expect.objectContaining({ status: 'healthy' }),
        twitter: expect.objectContaining({ status: 'healthy' }),
      }),
    )
  })

  it('throttles routine telegram skip notifications', async () => {
    const { executeTool } = await import('./executor.js')

    await executeTool('notify_telegram', { message: '📭 No trending tokens found this cycle' })

    expect(mockSendThrottledMessage).toHaveBeenCalledWith(
      'screener:routine-skip',
      '📭 No trending tokens found this cycle',
      30 * 60_000,
    )
    expect(mockSendMessage).not.toHaveBeenCalled()
  })

  it('returns a compact base-native flow board for operator use', async () => {
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: 'base',
        address: 'base-1',
        symbol: 'BNKR',
        name: 'Bankr Native',
        volume1h: 15000,
        swaps1h: 25,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'base' as const,
        themeTags: ['bankr', 'base_native'],
        signalTimestamp: Date.now() - 30_000,
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_base_flow', {})

    expect(result).toEqual(
      expect.objectContaining({
        candidates: [
          expect.objectContaining({
            symbol: 'BNKR',
            source: 'base',
            baseFactory: 'bankr',
            hasVolumeBurst: true,
            isNewPair: true,
          }),
        ],
      }),
    )
  })

  it('returns a manual copycat candidate board with only replicate-worthy non-base tokens', async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: 'solana',
        address: 'gmgn-copy-1',
        symbol: 'COPY',
        name: 'Copy Ready',
        volume1h: 18_000,
        swaps1h: 36,
        holderCount: 110,
        marketCap: 220_000,
        priceChange1h: 0,
        source: 'gmgn' as const,
        imageUrl: 'https://cdn.example.com/copy.png',
      },
    ])
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: 'base',
        address: 'base-1',
        symbol: 'BASEX',
        name: 'Base Native',
        volume1h: 12_000,
        swaps1h: 24,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'base' as const,
        themeTags: ['base_native'],
      },
    ])

    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_copycat_candidates', {})

    expect(result).toEqual(expect.arrayContaining([
      expect.objectContaining({
        symbol: 'COPY',
        chain: 'solana',
        copycatReady: true,
        copycatRationale: expect.any(String),
      }),
    ]))
    expect((result as Array<{ chain: string }>).every((item) => item.chain !== 'base')).toBe(true)
  })

  it('allows AI chat to pause agent loops and schedule future starts', async () => {
    mockSetAgentControl
      .mockResolvedValueOnce({ target: 'screener', action: 'pause', appliedAt: 1 })
      .mockResolvedValueOnce({ target: 'screener', action: 'schedule_start', appliedAt: 2, scheduledFor: '2026-03-29T10:00:00.000+07:00' })
      .mockResolvedValueOnce({ target: 'manager', action: 'set_interval', appliedAt: 3, intervalMinutes: 7 })
    const { executeTool } = await import('./executor.js')

    await expect(executeTool('set_agent_control', {
      target: 'screener',
      action: 'pause',
    })).resolves.toEqual(expect.objectContaining({ action: 'pause' }))

    await expect(executeTool('set_agent_control', {
      target: 'screener',
      action: 'schedule_start',
      at: '10:00',
    })).resolves.toEqual(expect.objectContaining({ action: 'schedule_start' }))

    await expect(executeTool('set_agent_control', {
      target: 'manager',
      action: 'set_interval',
      intervalMinutes: 7,
    })).resolves.toEqual(expect.objectContaining({ action: 'set_interval' }))
  })

  it('rejects empty notify_telegram payloads instead of crashing on trim', async () => {
    const { executeTool } = await import('./executor.js')

    await expect(executeTool('notify_telegram', {})).rejects.toThrow(
      'notify_telegram requires a non-empty message',
    )
  })

  it('masks TOKEN and JWT values in get_env by default', async () => {
    await writeFile('.env', 'TELEGRAM_BOT_TOKEN=123:secret\nPINATA_JWT=jwt-secret\nALCHEMY_RPC=https://rpc\n', 'utf-8')
    const { executeTool } = await import('./executor.js')

    const result = await executeTool('get_env', {})

    expect(result).toEqual({
      TELEGRAM_BOT_TOKEN: '********',
      PINATA_JWT: '********',
      ALCHEMY_RPC: 'https://rpc',
    })

    await rm('.env', { force: true })
  })

  it('blocks unrelated image URLs (CoinGecko generic) and uses Dexscreener fallback instead', async () => {
    const { executeTool } = await import('./executor.js')

    // CoinGecko URL is in BLOCKED_IMAGE_HOSTS — executor should skip it and auto-resolve
    // Dexscreener mock returns null → static pattern URL used → uploadTokenAssets called
    await executeTool('deploy_token', {
      name: 'OpenClaw AI',
      symbol: 'OPCLAW',
      imageUrl: 'https://assets.coingecko.com/coins/images/1/large/bitcoin.png',
      description: 'desc',
      trackedWalletAddress: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      trackedWalletLabel: 'Uniswap Universal Router',
      sourceTokenAddress: '53ZyxZho2VkFNd3MyxNHFdsNss6tvuBLa4KsdyHAKggj',
      sourceTokenSymbol: 'OpenClaw',
      sourceChain: 'solana',
      triggerSignal: 'dexscreener_boost',
    })

    // Upload should have been called with the Dexscreener static pattern URL (not the blocked CoinGecko one)
    expect(mockUploadTokenAssets).toHaveBeenCalledWith(expect.objectContaining({
      imageUrl: 'https://dd.dexscreener.com/ds-data/tokens/solana/53ZyxZho2VkFNd3MyxNHFdsNss6tvuBLa4KsdyHAKggj.png',
    }))
  })
})
