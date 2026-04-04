import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SourceHealthSnapshot } from "../source-health.js";
import type { TrendingToken } from "../types.js";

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
  mockFetchTwitterDeploySignals,
  mockFetchFarcasterDeploySignals,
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
  mockFetchGmgnNewPairs,
  mockFetchGmgnPumpFun,
} = vi.hoisted(() => ({
  mockAddToken: vi.fn().mockResolvedValue(undefined),
  mockFetchDexBoosts: vi.fn().mockResolvedValue([]),
  mockFetchDexLatestProfiles: vi.fn().mockResolvedValue([]),
  mockFetchGeckoTerminalTrending: vi.fn().mockResolvedValue([]),
  mockFetchGmgnTrending: vi.fn().mockResolvedValue([]),
  mockFetchBaseActivity: vi.fn().mockResolvedValue([]),
  mockFetchRelayShortlist: vi
    .fn()
    .mockResolvedValue({ status: "disabled", payload: null, error: null }),
  mockIsRelayEnabled: vi.fn(() =>
    Boolean(process.env.EXECUTOR_RELAY_ENABLED && process.env.EXECUTOR_RELAY_URL),
  ),
  mockGetSourceHealth: vi.fn<() => SourceHealthSnapshot>(() => ({
    gmgn: {
      source: "gmgn",
      status: "healthy",
      lastError: null,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      nextRetryAt: null,
    },
    farcaster: {
      source: "farcaster",
      status: "healthy",
      lastError: null,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      nextRetryAt: null,
    },
    twitter: {
      source: "twitter",
      status: "healthy",
      lastError: null,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      nextRetryAt: null,
    },
    base: {
      source: "base",
      status: "healthy",
      lastError: null,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      nextRetryAt: null,
    },
    zora: {
      source: "zora",
      status: "healthy",
      lastError: null,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      nextRetryAt: null,
    },
  })),
  mockMarkUsed: vi.fn().mockResolvedValue(undefined),
  mockFetchSocialDeploySignals: vi.fn().mockResolvedValue([]),
  mockFetchFarcasterDeploySignals: vi.fn().mockResolvedValue([]),
  mockFetchTwitterDeploySignals: vi.fn().mockResolvedValue([]),
  mockFetchGmgnNewPairs: vi.fn().mockResolvedValue([]),
  mockFetchGmgnPumpFun: vi.fn().mockResolvedValue([]),
  mockUploadTokenAssets: vi.fn().mockResolvedValue({
    imageUri: "ipfs://image",
    metadataUri: "ipfs://meta",
  }),
  mockBuildDeployConfig: vi.fn(),
  mockGetAgentControlStatus: vi.fn(() => ({
    initialized: true,
    agents: {
      screener: {
        enabled: true,
        intervalMs: 60000,
        lastRunAt: null,
        nextRunAt: null,
        scheduledAction: null,
      },
      manager: {
        enabled: true,
        intervalMs: 300000,
        lastRunAt: null,
        nextRunAt: null,
        scheduledAction: null,
      },
    },
  })),
  mockFilterFreshCandidates: vi.fn(async (keys: string[]) => keys),
  mockDeployToken: vi.fn().mockResolvedValue({
    address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    txHash: "0xdeploy",
  }),
  mockGetConfig: vi.fn(),
  mockGetTokenRewards: vi.fn().mockResolvedValue(1230000000000000n),
  mockGetWalletBalanceSummary: vi.fn().mockResolvedValue({
    address: "0x9999999999999999999999999999999999999999",
    balanceETH: "1.0",
    balanceUSD: 3500,
    ethUsdPrice: 3500,
  }),
  mockMarkCandidatesPresented: vi.fn().mockResolvedValue(undefined),
  mockSaveConfig: vi.fn().mockResolvedValue(undefined),
  mockSetAgentControl: vi.fn().mockResolvedValue({
    target: "screener",
    action: "pause",
    appliedAt: 1,
  }),
  mockRefreshOperationalAutomation: vi.fn().mockResolvedValue(undefined),
  mockPersistRuntimeHealthSnapshot: vi.fn().mockResolvedValue(undefined),
  mockSendMessage: vi.fn().mockResolvedValue(undefined),
  mockSendThrottledMessage: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../state.js", () => ({
  state: {
    addToken: mockAddToken,
    listTokens: vi.fn().mockResolvedValue([]),
    updateToken: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("../tracked-wallets.js", () => ({
  trackedWallets: {
    listAll: vi.fn().mockResolvedValue([]),
    selectWallet: vi.fn().mockResolvedValue(null),
    markUsed: mockMarkUsed,
  },
}));

vi.mock("../token-memory.js", () => ({
  tokenMemory: {
    getHistory: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("../wallet.js", () => ({
  getOurWallet: vi.fn().mockReturnValue("0x9999999999999999999999999999999999999999"),
  getCanonicalOurWallet: vi.fn().mockReturnValue("0x9999999999999999999999999999999999999999"),
  getSignerWallet: vi.fn().mockReturnValue("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
  getEthBalance: vi.fn().mockResolvedValue("1.0"),
  getWalletBalanceSummary: mockGetWalletBalanceSummary,
}));

vi.mock("../config.js", () => ({
  getConfig: mockGetConfig,
  saveConfig: mockSaveConfig,
}));

vi.mock("./screening.js", () => ({
  fetchGmgnTrending: mockFetchGmgnTrending,
  fetchGmgnNewPairs: mockFetchGmgnNewPairs,
  fetchGmgnPumpFun: mockFetchGmgnPumpFun,
  getRandomUserAgent: vi.fn().mockReturnValue("Mozilla/5.0"),
  getProfileMetadata: vi.fn(async () => null),
  analyzeContract: vi.fn(async () => ({ riskScore: 0, isSafe: true, riskFlags: [] })),
}));

vi.mock("./farcaster.js", () => ({
  fetchFarcasterDeploySignals: mockFetchFarcasterDeploySignals,
}));

vi.mock("./twitter.js", () => ({
  fetchTwitterDeploySignals: mockFetchTwitterDeploySignals,
  peekTwitterDeploySignals: mockFetchTwitterDeploySignals,
  searchTwitter: vi.fn().mockResolvedValue([]),
  searchTweets: vi.fn().mockResolvedValue({ tweets: [], totalEngagement: 0 }),
}));

vi.mock("../discovery/base/ecosystem.js", () => ({
  fetchBaseActivity: mockFetchBaseActivity,
  fetchBaseActivityLanes: vi.fn(async () => {
    const merged = await mockFetchBaseActivity();
    return {
      generatedAt: Date.now(),
      merged,
      lanes: {
        factoryPairs: merged.filter(
          (token: TrendingToken) =>
            token.baseFactory !== undefined ||
            (token.themeTags ?? []).some((tag: string) =>
              ["bankr", "clanker", "zora", "doppler", "virtual"].includes(tag),
            ),
        ),
        volumeBurst: merged.filter(
          (token: TrendingToken) =>
            token.hasVolumeBurst === true || (token.volume1h >= 8000 && token.swaps1h >= 18),
        ),
        smartWalletIn: merged.filter((token: TrendingToken) => token.smartWalletIn === true),
        xTagged: merged.filter(
          (token: TrendingToken) =>
            token.xSignalSource !== undefined ||
            (token.themeTags ?? []).some((tag: string) =>
              ["bankrbot", "clankerdeploy", "x_tag_bankr", "x_tag_clanker"].includes(tag),
            ),
        ),
      },
    };
  }),
}));

vi.mock("./deployer.js", () => ({
  uploadTokenAssets: mockUploadTokenAssets,
  buildDeployConfig: mockBuildDeployConfig,
  deployToken: mockDeployToken,
  getTokenRewards: mockGetTokenRewards,
  claimTokenRewards: vi.fn().mockResolvedValue(null),
}));

vi.mock("../telegram.js", () => ({
  sendDeployNotification: vi.fn().mockResolvedValue(undefined),
  sendMessage: mockSendMessage,
  sendThrottledMessage: mockSendThrottledMessage,
}));

vi.mock("../candidate-memory.js", () => ({
  candidateMemory: {
    filterFreshCandidates: mockFilterFreshCandidates,
    markCandidatesPresented: mockMarkCandidatesPresented,
  },
}));

vi.mock("../agent-control.js", () => ({
  getAgentControlStatus: mockGetAgentControlStatus,
  setAgentControl: mockSetAgentControl,
  refreshOperationalAutomation: mockRefreshOperationalAutomation,
}));

vi.mock("../source-health.js", () => ({
  getSourceHealth: mockGetSourceHealth,
  sourceHealth: {
    touch: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
  },
}));

vi.mock("../relay-client.js", () => ({
  fetchRelayShortlist: mockFetchRelayShortlist,
  isRelayEnabled: mockIsRelayEnabled,
}));

vi.mock("../runtime-health.js", () => ({
  persistRuntimeHealthSnapshot: mockPersistRuntimeHealthSnapshot,
}));

describe("executeTool runtime behavior", () => {
  beforeEach(() => {
    mockAddToken.mockClear();
    mockFetchDexBoosts.mockReset();
    mockFetchDexLatestProfiles.mockReset();
    mockFetchDexLatestProfiles.mockResolvedValue([]);
    mockFetchBaseActivity.mockReset();
    mockFetchBaseActivity.mockResolvedValue([]);
    mockFetchGeckoTerminalTrending.mockReset();
    mockFetchGeckoTerminalTrending.mockResolvedValue([]);
    mockFetchGmgnTrending.mockReset();
    mockFetchGmgnTrending.mockResolvedValue([]);
    mockFetchTwitterDeploySignals.mockReset();
    mockFetchTwitterDeploySignals.mockResolvedValue([]);
    mockFetchFarcasterDeploySignals.mockReset();
    mockFetchFarcasterDeploySignals.mockResolvedValue([]);
    mockFetchGmgnNewPairs.mockReset();
    mockFetchGmgnNewPairs.mockResolvedValue([]);
    mockFetchGmgnPumpFun.mockReset();
    mockFetchGmgnPumpFun.mockResolvedValue([]);
    mockFetchRelayShortlist.mockReset();
    mockFetchRelayShortlist.mockResolvedValue({ status: "disabled", payload: null, error: null });
    mockIsRelayEnabled.mockReset();
    mockIsRelayEnabled.mockImplementation(() =>
      Boolean(process.env.EXECUTOR_RELAY_ENABLED && process.env.EXECUTOR_RELAY_URL),
    );
    mockPersistRuntimeHealthSnapshot.mockClear();
    mockGetSourceHealth.mockReset();
    mockGetSourceHealth.mockImplementation(() => ({
      gmgn: {
        source: "gmgn",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: null,
        lastSuccessAt: null,
        nextRetryAt: null,
      },
      farcaster: {
        source: "farcaster",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: null,
        lastSuccessAt: null,
        nextRetryAt: null,
      },
      twitter: {
        source: "twitter",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: null,
        lastSuccessAt: null,
        nextRetryAt: null,
      },
      base: {
        source: "base",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: null,
        lastSuccessAt: null,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: null,
        lastSuccessAt: null,
        nextRetryAt: null,
      },
    }));
    mockUploadTokenAssets.mockClear();
    mockGetAgentControlStatus.mockClear();
    mockFilterFreshCandidates.mockReset();
    mockFilterFreshCandidates.mockImplementation(async (keys: string[]) => keys);
    mockMarkUsed.mockClear();
    mockMarkCandidatesPresented.mockClear();
    mockSetAgentControl.mockClear();
    mockRefreshOperationalAutomation.mockClear();
    mockSendMessage.mockClear();
    mockSendThrottledMessage.mockClear();
    mockSaveConfig.mockClear();
    mockGetConfig.mockReset();
    mockGetConfig.mockResolvedValue({
      deployment: {
        minEthReserve: 0.05,
        vanityAddress: false,
        defaultMarketCapEth: 10,
        fees: { type: "static", clankerFeePercent: 10, pairedFeePercent: 10 },
      },
      operations: {
        quietHoursEnabled: false,
        quietHoursStart: "23:00",
        quietHoursEnd: "07:00",
        morningBriefingEnabled: true,
        morningBriefingTime: "07:30",
      },
      walletOverrides: {
        signerPrivateKey: undefined,
        tokenAdmin: "0x1111111111111111111111111111111111111111",
        feeRecipient: "0x2222222222222222222222222222222222222222",
      },
      screening: { minVolume1h: 0, minHolderCount: 0 },
    });
    mockBuildDeployConfig.mockReset();
    mockDeployToken.mockClear();
    mockGetTokenRewards.mockReset();
    mockBuildDeployConfig.mockResolvedValue({
      name: "Token",
      symbol: "TOK",
      image: "ipfs://image",
      tokenAdmin: "0x1111111111111111111111111111111111111111",
      chainId: 8453,
      metadata: { description: "desc" },
      context: { interface: "executor", platform: "base" },
      pool: {
        pairedToken: "WETH",
        tickIfToken0IsClanker: -230400,
        tickSpacing: 200,
        positions: [],
      },
      fees: { type: "static", clankerFee: 1000, pairedFee: 1000 },
      rewards: {
        recipients: [
          {
            admin: "0x9999999999999999999999999999999999999999",
            recipient: "0x9999999999999999999999999999999999999999",
            bps: 1,
            token: "Both",
          },
          {
            admin: "0x9999999999999999999999999999999999999999",
            recipient: "0x2222222222222222222222222222222222222222",
            bps: 9999,
            token: "Both",
          },
        ],
      },
      vanity: false,
    });
    mockGetTokenRewards.mockResolvedValue(1230000000000000n);
  });

  it("stores the effective tokenAdmin from deploy config in state", async () => {
    const { executeTool } = await import("./executor.js");

    await executeTool("deploy_token", {
      name: "Token",
      symbol: "TOK",
      imageUrl: "https://assets.bankr.bot/token.png",
      description: "desc",
      trackedWalletAddress: "0x3333333333333333333333333333333333333333",
      trackedWalletLabel: "Wallet",
      sourceTokenAddress: "source-addr",
      sourceTokenSymbol: "SRC",
      sourceChain: "solana",
      triggerSignal: "gmgn_volume_spike",
    });

    expect(mockAddToken).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenAdmin: "0x1111111111111111111111111111111111111111",
      }),
    );
  });

  it("rejects invalid deploy payloads before asset upload starts", async () => {
    const { executeTool } = await import("./executor.js");

    await expect(
      executeTool("deploy_token", {
        name: "Token",
        symbol: "TOK",
        description: "desc",
        trackedWalletAddress: "0x3333333333333333333333333333333333333333",
        trackedWalletLabel: "Wallet",
        sourceTokenAddress: "source-addr",
        sourceTokenSymbol: "SRC",
        sourceChain: "ethereum" as unknown as "solana",
        triggerSignal: "gmgn_volume_spike",
      }),
    ).rejects.toThrow();

    expect(mockUploadTokenAssets).not.toHaveBeenCalled();
    expect(mockDeployToken).not.toHaveBeenCalled();
  });

  it("rejects base-native replication deploys at the tool boundary", async () => {
    const { executeTool } = await import("./executor.js");

    await expect(
      executeTool("deploy_token", {
        name: "BaseToken",
        symbol: "BASE",
        imageUrl: "https://example.com/token.png",
        description: "desc",
        trackedWalletAddress: "0x3333333333333333333333333333333333333333",
        trackedWalletLabel: "Wallet",
        sourceTokenAddress: "source-addr",
        sourceTokenSymbol: "BASE",
        sourceChain: "base",
        triggerSignal: "base_activity",
      }),
    ).rejects.toThrow(/base-native/i);

    expect(mockUploadTokenAssets).not.toHaveBeenCalled();
    expect(mockDeployToken).not.toHaveBeenCalled();
  });

  it("updates wallet overrides through the config tool for agent chat", async () => {
    const { executeTool } = await import("./executor.js");

    await executeTool("set_wallet_config", {
      tokenAdmin: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      feeRecipient: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    });

    expect(mockSaveConfig).toHaveBeenCalledWith(
      "walletOverrides",
      expect.objectContaining({
        tokenAdmin: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        feeRecipient: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      }),
    );
  });

  it("updates deploy/runtime preferences through a single AI tool", async () => {
    const { executeTool } = await import("./executor.js");

    await executeTool("set_deploy_preferences", {
      clankerFeePercent: 12,
      pairedFeePercent: 8,
      quietHoursEnabled: true,
      quietHoursStart: "22:00",
      quietHoursEnd: "06:00",
      morningBriefingTime: "07:15",
    });

    expect(mockSaveConfig).toHaveBeenCalledWith(
      "deployment",
      expect.objectContaining({
        fees: expect.objectContaining({
          clankerFeePercent: 12,
          pairedFeePercent: 8,
        }),
      }),
    );
    expect(mockSaveConfig).toHaveBeenCalledWith(
      "operations",
      expect.objectContaining({
        quietHoursEnabled: true,
        quietHoursStart: "22:00",
        quietHoursEnd: "06:00",
        morningBriefingTime: "07:15",
      }),
    );
  });

  it("accepts defaultMarketCap alias when updating deploy preferences", async () => {
    const { executeTool } = await import("./executor.js");

    await executeTool("set_deploy_preferences", {
      defaultMarketCap: 12.5,
    });

    expect(mockSaveConfig).toHaveBeenCalledWith(
      "deployment",
      expect.objectContaining({
        defaultMarketCapEth: 12.5,
      }),
    );
  });

  it("returns full deploy preferences for AI chat", async () => {
    const { executeTool } = await import("./executor.js");
    const result = await executeTool("get_deploy_preferences", {});

    expect(result).toEqual(
      expect.objectContaining({
        signerWallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        canonicalWallet: "0x9999999999999999999999999999999999999999",
        signerPrivateKeyConfigured: false,
        deployment: expect.objectContaining({
          fees: expect.objectContaining({ clankerFeePercent: 10 }),
        }),
        operations: expect.objectContaining({
          morningBriefingEnabled: true,
        }),
      }),
    );
  });

  it("returns ETH and USD values from get_wallet_balance", async () => {
    const { executeTool } = await import("./executor.js");
    const result = await executeTool("get_wallet_balance", {});

    expect(result).toEqual({
      address: "0x9999999999999999999999999999999999999999",
      balanceETH: "1.0",
      balanceUSD: 3500,
      ethUsdPrice: 3500,
    });
  });

  it("is efficient and skips redundant searches when GMGN returns healthy cross-chain candidates", async () => {
    mockFetchGmgnTrending
      .mockResolvedValueOnce([
        {
          chain: "solana",
          address: "gmgn-1",
          symbol: "GMGN1",
          name: "GMGN One",
          volume1h: 18000,
          swaps1h: 45,
          holderCount: 120,
          marketCap: 180000,
          priceChange1h: 0,
          source: "gmgn" as const,
        },
      ])
      .mockResolvedValueOnce([
        {
          chain: "bsc",
          address: "gmgn-2",
          symbol: "GMGN2",
          name: "GMGN Two",
          volume1h: 17000,
          swaps1h: 42,
          holderCount: 90,
          marketCap: 140000,
          priceChange1h: 0,
          source: "gmgn" as const,
        },
      ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol", "bsc"] })) as {
      candidates: TrendingToken[];
    };

    expect(Array.isArray(result.candidates)).toBe(true);
    expect(result.candidates.map((item) => item.symbol)).toEqual(["GMGN1", "GMGN2"]);
  });

  it("uses relay shortlist before local cross-chain discovery when relay is healthy", async () => {
    mockFetchRelayShortlist.mockResolvedValue({
      status: "success",
      error: null,
      payload: {
        version: 1,
        generatedAt: 1_711_785_600_000,
        expiresAt: 1_711_785_900_000,
        collector: "cloudflare-relay",
        sourceHealth: { gmgn: "degraded", farcaster: "healthy", twitter: "healthy", base: "idle" },
        candidates: [
          {
            chain: "solana",
            address: "relay-sol-1",
            symbol: "RLY1",
            name: "Relay One",
            volume1h: 22_000,
            swaps1h: 44,
            holderCount: 140,
            marketCap: 210_000,
            priceChange1h: 0,
            source: "gmgn" as const,
            originEvidence: ["gmgn"],
            signalTimestamp: 1_711_785_600_000,
          },
        ],
      },
    });
    mockFetchTwitterDeploySignals.mockResolvedValue([
      {
        chain: "base",
        address: "tweet:relay-base-1",
        symbol: "BASE1",
        name: "Base Deploy",
        volume1h: 16_000,
        swaps1h: 45,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "twitter" as const,
      },
    ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol"] })) as {
      candidates: TrendingToken[];
    };

    expect(result.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbol: "RLY1" }),
        expect.objectContaining({ symbol: "BASE1" }),
      ]),
    );
    expect(mockFetchGmgnTrending).not.toHaveBeenCalled();
  });

  it("persists relay health after attempting relay intake", async () => {
    process.env.EXECUTOR_RELAY_ENABLED = "true";
    process.env.EXECUTOR_RELAY_URL = "https://relay.example/shortlist";
    mockFetchRelayShortlist.mockResolvedValue({
      status: "network_error",
      payload: null,
      error: "connect timeout",
    });

    const { executeTool } = await import("./executor.js");
    await executeTool("fetch_trending_tokens", { chains: ["sol"] });

    expect(mockPersistRuntimeHealthSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        relay: expect.objectContaining({
          status: "failed",
          enabled: true,
          lastError: "connect timeout",
        }),
      }),
    );
  });

  it("limits trending payload size before sending results back to the LLM", async () => {
    mockFetchGmgnTrending.mockResolvedValue(
      Array.from({ length: 25 }, (_, index) => ({
        chain: "solana",
        address: `token-${index}`,
        symbol: `TOK${index}`,
        name: `Token ${index}`,
        volume1h: 20000,
        swaps1h: 50,
        holderCount: 120,
        marketCap: 0,
        priceChange1h: 0,
        source: "gmgn" as const,
      })),
    );
    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol"] })) as {
      candidates: TrendingToken[];
    };

    expect(Array.isArray(result.candidates)).toBe(true);
    expect(result.candidates.length).toBeLessThanOrEqual(12);
  });

  it("returns backend-ranked candidates with compact decision hints for the screener", async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: "solana",
        address: "dex-strong",
        symbol: "STRONG",
        name: "Strong Token",
        volume1h: 25000,
        swaps1h: 60,
        holderCount: 150,
        marketCap: 350_000,
        priceChange1h: 0,
        source: "gmgn" as const,
      },
    ]);
    mockFetchTwitterDeploySignals.mockResolvedValue([
      {
        chain: "base",
        address: "tweet:1",
        symbol: "FAST",
        name: "Fast Deploy",
        volume1h: 22000,
        swaps1h: 55,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "twitter" as const,
      },
    ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol"] })) as {
      candidates: TrendingToken[];
    };

    expect(result.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbol: "FAST", deployUrgency: "immediate", signalTier: "high" }),
        expect.objectContaining({ symbol: "STRONG", deployUrgency: "review", signalTier: "high" }),
      ]),
    );
  });

  it("returns compact narrative prediction hints tied to real triggers", async () => {
    mockFetchTwitterDeploySignals.mockResolvedValue([
      {
        chain: "base",
        address: "tweet:meta-1",
        symbol: "GROKX",
        name: "Agent Grok X",
        volume1h: 21000,
        swaps1h: 50,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "twitter" as const,
        themeTags: ["ai", "bankr", "base_native"],
        signalTimestamp: Date.now() - 15_000,
      },
    ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol"] })) as {
      candidates: TrendingToken[];
    };

    expect(result.candidates).toEqual([
      expect.objectContaining({
        symbol: "GROKX",
        narrativeCluster: expect.stringMatching(/ai|agent|bot/i),
      }),
    ]);
  });

  it("prioritizes explicit bankrbot base signals above generic base social candidates", async () => {
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: "base",
        address: "bankrbot-1",
        symbol: "BNKRX",
        name: "Bankr Fast",
        volume1h: 24000,
        swaps1h: 65,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "base" as const,
        themeTags: ["bankr", "bankrbot", "base_native"],
        signalTimestamp: Date.now() - 20_000,
      },
    ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol"] })) as {
      candidates: TrendingToken[];
    };

    expect(result.candidates).toEqual(
      expect.arrayContaining([expect.objectContaining({ symbol: "BNKRX" })]),
    );
  });

  it("adds blockers to review candidates that still need confirmation", async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: "bsc",
        address: "dex-cool",
        symbol: "BSCX",
        name: "BSC Copier",
        volume1h: 19000,
        swaps1h: 45,
        holderCount: 35,
        marketCap: 40_000,
        priceChange1h: 0,
        source: "gmgn" as const,
      },
    ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["bsc"] })) as {
      candidates: TrendingToken[];
    };

    expect(result.candidates).toEqual([
      expect.objectContaining({ symbol: "BSCX", deployUrgency: "review" }),
    ]);
  });

  it("keeps fresh base burst candidates on the radar in the base operator board", async () => {
    mockFetchBaseActivity.mockResolvedValue([
      {
        chain: "base",
        address: "base-burst-1",
        symbol: "BURST",
        name: "Burst Candidate",
        volume1h: 9000,
        swaps1h: 22,
        holderCount: 4,
        marketCap: 28000,
        priceChange1h: 0,
        source: "base" as const,
        themeTags: ["virtual", "base_native"],
        signalTimestamp: Date.now() - 120_000,
      },
    ]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("get_base_flow", {})) as { candidates: TrendingToken[] };

    expect(result.candidates).toEqual(
      expect.arrayContaining([expect.objectContaining({ symbol: "BURST", hasVolumeBurst: true })]),
    );
  });

  it("filters out recently presented candidates before returning shortlist", async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: "solana",
        address: "sol-fresh",
        symbol: "FRESH",
        name: "Fresh Token",
        volume1h: 22000,
        swaps1h: 55,
        holderCount: 80,
        marketCap: 200_000,
        priceChange1h: 0,
        source: "gmgn" as const,
      },
    ]);
    mockFilterFreshCandidates.mockResolvedValue(["solana:sol-fresh"]);

    const { executeTool } = await import("./executor.js");
    const result = (await executeTool("fetch_trending_tokens", { chains: ["sol"] })) as {
      candidates: TrendingToken[];
    };

    expect(result.candidates).toEqual([expect.objectContaining({ symbol: "FRESH" })]);
  });

  it("serializes pending rewards into LLM-friendly ETH values", async () => {
    const { executeTool } = await import("./executor.js");
    const result = await executeTool("get_pending_rewards", {
      tokenAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });

    expect(result).toEqual({
      tokenAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      pendingRewardsWei: "1230000000000000",
      pendingRewardsETH: "0.00123",
      claimable: true,
    });
  });

  it("rejects invalid wallet override addresses from agent chat", async () => {
    const { executeTool } = await import("./executor.js");
    await expect(
      executeTool("set_wallet_config", { tokenAdmin: "not-an-address" }),
    ).rejects.toThrow();
  });

  it("returns source health for AI chat and operator decisions", async () => {
    const { executeTool } = await import("./executor.js");
    const result = await executeTool("get_source_health", {});
    expect(result).toEqual(expect.objectContaining({ gmgn: expect.any(Object) }));
  });

  it("throttles routine telegram skip notifications", async () => {
    const { executeTool } = await import("./executor.js");
    await executeTool("notify_telegram", { message: "📭 No trending tokens found" });
    expect(mockSendThrottledMessage).toHaveBeenCalled();
  });

  it("blocks coingecko image URLs and throws if no valid images remain", async () => {
    const { executeTool } = await import("./executor.js");

    await expect(
      executeTool("deploy_token", {
        name: "OpenClaw AI",
        symbol: "OPCLAW",
        imageUrl: "https://assets.coingecko.com/coins/images/1/large/bitcoin.png",
        description: "desc",
        trackedWalletAddress: "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD",
        trackedWalletLabel: "Uniswap",
        sourceTokenAddress: "OPCLAW-ADDR",
        sourceTokenSymbol: "OPCLAW",
        sourceChain: "solana",
        triggerSignal: "gmgn",
      }),
    ).rejects.toThrow(/No image source found for/);

    expect(mockUploadTokenAssets).not.toHaveBeenCalled();
  });
});
