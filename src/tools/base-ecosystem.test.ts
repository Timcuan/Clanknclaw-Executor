import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockTrackedWalletListAll,
  mockFetchSocialDeploySignals,
  mockPeekSocialDeploySignals,
  mockFetchGmgnTrending,
  mockFetchZoraBaseActivity,
  mockFetchOnchainFactorySignals,
} = vi.hoisted(() => ({
  mockFetchOnchainFactorySignals: vi.fn().mockResolvedValue([]),
  mockTrackedWalletListAll: vi.fn().mockResolvedValue([
    {
      address: "0xaaa0000000000000000000000000000000000001",
      label: "Alpha Wallet",
      category: "base_whale",
      tags: ["base"],
      lastUsed: 0,
      usageCount: 0,
    },
  ]),
  mockFetchSocialDeploySignals: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "x-1",
      symbol: "CLNKR",
      name: "Clanker Fast",
      volume1h: 12000,
      swaps1h: 20,
      holderCount: 0,
      marketCap: 0,
      priceChange1h: 0,
      source: "twitter",
      themeTags: ["twitter", "deploy", "clanker", "x_tag_clanker", "base_native"],
      signalTimestamp: Date.now() - 20_000,
    },
  ]),
  mockPeekSocialDeploySignals: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "x-1",
      symbol: "CLNKR",
      name: "Clanker Fast",
      volume1h: 12000,
      swaps1h: 20,
      holderCount: 0,
      marketCap: 0,
      priceChange1h: 0,
      source: "twitter",
      themeTags: ["twitter", "deploy", "clanker", "x_tag_clanker", "base_native"],
      signalTimestamp: Date.now() - 20_000,
    },
  ]),
  mockFetchBaseSocialSignals: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "social-1",
      symbol: "BNKR",
      name: "Bankr Native",
      volume1h: 15000,
      swaps1h: 25,
      holderCount: 0,
      marketCap: 0,
      priceChange1h: 0,
      source: "base",
      themeTags: ["bankr", "base_native"],
    },
  ]),
  mockPeekBaseSocialSignals: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "social-1",
      symbol: "BNKR",
      name: "Bankr Native",
      volume1h: 15000,
      swaps1h: 25,
      holderCount: 0,
      marketCap: 0,
      priceChange1h: 0,
      source: "base",
      themeTags: ["bankr", "base_native"],
    },
  ]),
  mockFetchBankrBaseSignals: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "bankr-1",
      symbol: "BFAST",
      name: "Bankr Fast",
      volume1h: 22000,
      swaps1h: 28,
      holderCount: 0,
      marketCap: 0,
      priceChange1h: 0,
      source: "base",
      themeTags: ["bankr", "bankrbot", "base_native"],
    },
  ]),
  mockPeekBankrBaseSignals: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "bankr-1",
      symbol: "BFAST",
      name: "Bankr Fast",
      volume1h: 22000,
      swaps1h: 28,
      holderCount: 0,
      marketCap: 0,
      priceChange1h: 0,
      source: "base",
      themeTags: ["bankr", "bankrbot", "base_native"],
    },
  ]),
  mockFetchGmgnTrending: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "gmgn-1",
      symbol: "BURST",
      name: "Burst Pool",
      volume1h: 9200,
      swaps1h: 21,
      holderCount: 0,
      marketCap: 75000,
      priceChange1h: 0,
      source: "gmgn",
      themeTags: ["base_native"],
      signalTimestamp: Date.now() - 15_000,
    },
    {
      chain: "base",
      address: "gmgn-2",
      symbol: "SMART",
      name: "Smart Wallet In",
      volume1h: 4800,
      swaps1h: 9,
      holderCount: 0,
      marketCap: 66000,
      priceChange1h: 0,
      source: "gmgn",
      themeTags: ["virtual", "base_native", "wallet:0xaaa0000000000000000000000000000000000001"],
      signalTimestamp: Date.now() - 30_000,
    },
    {
      chain: "base",
      address: "gmgn-3",
      symbol: "FAKEW",
      name: "Unknown Wallet Ping",
      volume1h: 5100,
      swaps1h: 10,
      holderCount: 0,
      marketCap: 54000,
      priceChange1h: 0,
      source: "gmgn",
      themeTags: ["virtual", "base_native", "wallet:0xdead000000000000000000000000000000000000"],
      signalTimestamp: Date.now() - 45_000,
    },
  ]),
  mockFetchZoraBaseActivity: vi.fn().mockResolvedValue([
    {
      chain: "base",
      address: "zora-1",
      symbol: "ZORAH",
      name: "Zora Hit",
      volume1h: 18000,
      swaps1h: 0,
      holderCount: 0,
      marketCap: 190000,
      priceChange1h: 0,
      source: "base",
      themeTags: ["zora", "base_native"],
      signalTimestamp: Date.now() - 60_000,
    },
  ]),
}));

vi.mock("./twitter.js", () => ({
  fetchTwitterDeploySignals: mockFetchSocialDeploySignals,
  peekTwitterDeploySignals: mockPeekSocialDeploySignals,
}));

vi.mock("../tracked-wallets.js", () => ({
  trackedWallets: {
    listAll: mockTrackedWalletListAll,
  },
}));

vi.mock("./screening.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./screening.js")>();
  return {
    ...actual,
    fetchGmgnTrending: mockFetchGmgnTrending,
    fetchZoraBaseActivity: mockFetchZoraBaseActivity,
  };
});

vi.mock("../discovery/base/factory-monitor.js", () => ({
  fetchOnchainFactorySignals: mockFetchOnchainFactorySignals,
}));

vi.mock("../source-health.js", () => ({
  sourceHealth: {
    touch: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
  },
}));

describe("fetchBaseActivity", () => {
  beforeEach(() => {
    mockTrackedWalletListAll.mockClear();
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: "base",
        address: "gmgn-1",
        symbol: "BFAST",
        name: "Burst Fast",
        volume1h: 25000,
        swaps1h: 20,
        holderCount: 50,
        marketCap: 100000,
        priceChange1h: 5,
        source: "gmgn",
        themeTags: ["bankr", "base_native"],
      },
      {
        chain: "base",
        address: "gmgn-2",
        symbol: "SMART",
        name: "Smart Wallet",
        volume1h: 3000,
        swaps1h: 5,
        holderCount: 20,
        marketCap: 45000,
        priceChange1h: 0,
        source: "gmgn",
        themeTags: ["virtual", "base_native", "wallet:0xaaa0000000000000000000000000000000000001"],
      },
      {
        chain: "base",
        address: "gmgn-3",
        symbol: "FAKEW",
        name: "Fake Wallet",
        volume1h: 5100,
        swaps1h: 10,
        holderCount: 15,
        marketCap: 25000,
        priceChange1h: 0,
        source: "gmgn",
        themeTags: ["virtual", "base_native", "wallet:0xdead000000000000000000000000000000000000"],
      },
      {
        chain: "base",
        address: "gmgn-burst",
        symbol: "BURST",
        name: "Burst Token",
        volume1h: 10000,
        swaps1h: 20,
        holderCount: 10,
        marketCap: 50000,
        priceChange1h: 0,
        source: "gmgn",
        themeTags: ["clanker", "base_native"],
      },
    ]);
    mockFetchZoraBaseActivity.mockResolvedValue([
      {
        chain: "base",
        address: "zora-1",
        symbol: "ZORAH",
        name: "Zora High",
        volume1h: 7000,
        swaps1h: 12,
        holderCount: 8,
        marketCap: 150000,
        priceChange1h: 0,
        source: "base",
        themeTags: ["zora", "base_native"],
      },
    ]);
    mockFetchSocialDeploySignals.mockResolvedValue([
      {
        chain: "base",
        address: "x-1",
        symbol: "CLNKR",
        name: "Clanker Fast",
        volume1h: 12000,
        swaps1h: 20,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "twitter",
        themeTags: ["twitter", "deploy", "clanker", "x_tag_clanker", "base_native"],
        signalTimestamp: Date.now() - 20_000,
      },
    ]);
    mockFetchOnchainFactorySignals.mockResolvedValue([]);
    mockTrackedWalletListAll.mockResolvedValue([
      {
        address: "0xaaa0000000000000000000000000000000000001",
        label: "Alpha Wallet",
        category: "base_whale",
        tags: ["base"],
        lastUsed: 0,
        usageCount: 0,
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ chainId: "base", tokenAddress: "boost-1", totalAmount: 10 }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ chainId: "base", tokenAddress: "profile-1" }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              chainId: "base",
              baseToken: { address: "boost-1", name: "Boost One", symbol: "BST" },
              volume: { h1: 5000, h24: 10000 },
              txns: { h1: { buys: 8, sells: 4 } },
              fdv: 125000,
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              chainId: "base",
              baseToken: { address: "profile-1", name: "Profile One", symbol: "PRO" },
              volume: { h1: 9000, h24: 18000 },
              txns: { h1: { buys: 10, sells: 5 } },
              fdv: 220000,
            },
          ],
        }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it("combines multiple base-native sources into one sorted opportunity list", async () => {
    const { fetchBaseActivity } = await import("../discovery/base/ecosystem.js");
    const tokens = await fetchBaseActivity();
    const symbols = tokens.map((token) => token.symbol);
    expect(symbols).toContain("BFAST");
    expect(symbols).toContain("CLNKR");
    expect(symbols).toContain("BURST");
    expect(symbols).toContain("ZORAH");
    expect(symbols).toContain("SMART");
    expect(symbols).toContain("FAKEW");
    expect(tokens[0]).toEqual(
      expect.objectContaining({ symbol: "BFAST", source: "base", chain: "base" }),
    );
    expect(tokens[2]).toEqual(
      expect.objectContaining({ symbol: "BURST", source: "base", chain: "base" }),
    );
  });

  it("prefers fresh burst activity over slower higher-volume legacy entries", async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: "base",
        address: "gmgn-1",
        symbol: "BFAST",
        name: "Burst Fast",
        volume1h: 15000,
        swaps1h: 30,
        holderCount: 50,
        marketCap: 100000,
        priceChange1h: 5,
        source: "gmgn",
        themeTags: ["bankr", "base_native"],
      },
      {
        chain: "base",
        address: "gmgn-burst",
        symbol: "BURST",
        name: "Burst Token",
        volume1h: 10000,
        swaps1h: 20,
        holderCount: 10,
        marketCap: 50000,
        priceChange1h: 0,
        source: "gmgn",
        themeTags: ["clanker", "base_native"],
      },
    ]);
    mockFetchZoraBaseActivity.mockResolvedValueOnce([
      {
        chain: "base",
        address: "older-1",
        symbol: "OLDER",
        name: "Older Volume",
        volume1h: 20000,
        swaps1h: 5,
        holderCount: 100,
        marketCap: 500000,
        priceChange1h: 0,
        source: "base",
        themeTags: ["zora", "base_native"],
        signalTimestamp: Date.now() - 90 * 60_000,
      },
    ]);
    mockFetchSocialDeploySignals.mockResolvedValue([]);

    const { fetchBaseActivity } = await import("../discovery/base/ecosystem.js");
    const tokens = await fetchBaseActivity();

    expect(tokens[0]).toEqual(expect.objectContaining({ symbol: "BFAST" }));
    expect(tokens.findIndex((item) => item.symbol === "BURST")).toBeLessThan(
      tokens.findIndex((item) => item.symbol === "OLDER"),
    );
  });

  it("can preview base activity without consuming social signals", async () => {
    const twitter = await import("./twitter.js");
    const { fetchBaseActivity } = await import("../discovery/base/ecosystem.js");
    mockFetchSocialDeploySignals.mockClear();
    mockPeekSocialDeploySignals.mockClear();
    await fetchBaseActivity({ consumeSocialSignals: false });
    expect(twitter.fetchTwitterDeploySignals).not.toHaveBeenCalled();
    expect(twitter.peekTwitterDeploySignals).toHaveBeenCalled();
  });

  it("builds lane-aware base activity payloads", async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: "base",
        address: "gmgn-1",
        symbol: "BFAST",
        name: "Burst Fast",
        volume1h: 9000,
        swaps1h: 20,
        holderCount: 50,
        marketCap: 100000,
        priceChange1h: 5,
        source: "gmgn",
        themeTags: ["bankr", "base_native"],
      },
      {
        chain: "base",
        address: "gmgn-2",
        symbol: "SMART",
        name: "Smart Wallet",
        volume1h: 3000,
        swaps1h: 5,
        holderCount: 20,
        marketCap: 45000,
        priceChange1h: 0,
        source: "gmgn",
        themeTags: ["virtual", "base_native", "wallet:0xaaa0000000000000000000000000000000000001"],
      },
      {
        chain: "base",
        address: "gmgn-3",
        symbol: "FAKEW",
        name: "Fake Wallet",
        volume1h: 5100,
        swaps1h: 10,
        holderCount: 15,
        marketCap: 25000,
        priceChange1h: 0,
        source: "gmgn",
        themeTags: ["virtual", "base_native", "wallet:0xdead000000000000000000000000000000000000"],
      },
    ]);
    mockFetchSocialDeploySignals.mockResolvedValue([
      {
        chain: "base",
        address: "tweet-1",
        symbol: "CLNKR",
        name: "Clanker Deploy",
        volume1h: 10000,
        swaps1h: 25,
        holderCount: 10,
        marketCap: 0,
        priceChange1h: 0,
        source: "twitter",
        themeTags: ["x_tag_clanker", "base_native"],
      },
    ]);

    const { fetchBaseActivityLanes } = await import("../discovery/base/ecosystem.js");
    const payload = await fetchBaseActivityLanes();

    expect(payload.generatedAt).toEqual(expect.any(Number));
    expect(payload.lanes.xTagged).toEqual([
      expect.objectContaining({
        symbol: "CLNKR",
      }),
    ]);
    expect(payload.lanes.factoryPairs).toContainEqual(expect.objectContaining({ symbol: "BFAST" }));
    expect(payload.lanes.factoryPairs).toContainEqual(expect.objectContaining({ symbol: "ZORAH" }));
    expect(payload.lanes.factoryPairs).toContainEqual(expect.objectContaining({ symbol: "FAKEW" }));
    expect(payload.lanes.volumeBurst).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbol: "BFAST" }),
        expect.objectContaining({ symbol: "CLNKR" }),
      ]),
    );
    expect(payload.lanes.smartWalletIn).toEqual(
      expect.arrayContaining([expect.objectContaining({ symbol: "SMART" })]),
    );
    expect(payload.lanes.smartWalletIn).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ symbol: "FAKEW" })]),
    );
  });

  it("detects and priorities on-chain factory deployments", async () => {
    mockFetchOnchainFactorySignals.mockResolvedValue([
      {
        chain: "base",
        address: "factory-1",
        symbol: "NEW",
        name: "New Token",
        volume1h: 10000,
        swaps1h: 10,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "base",
        isExplicitDeploySignal: true,
        themeTags: ["clanker", "base_native", "onchain_factory"],
      },
    ]);

    const { fetchBaseActivityLanes } = await import("../discovery/base/ecosystem.js");
    const payload = await fetchBaseActivityLanes();

    expect(payload.lanes.factoryPairs).toContainEqual(
      expect.objectContaining({ symbol: "NEW", address: "factory-1" }),
    );
  });
});
