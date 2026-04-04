import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../agent.js", () => ({
  runAgent: vi.fn().mockResolvedValue("Screener cycle complete. Deployed HYPE token."),
}));

vi.mock("../wallet.js", () => ({
  getOurWallet: vi.fn().mockReturnValue("0x1234567890123456789012345678901234567890"),
}));

vi.mock("../discovery/base/ecosystem.js", () => ({
  fetchBaseActivity: vi.fn().mockResolvedValue([
    {
      symbol: "BASE",
      name: "Base",
      address: "0x1",
      chain: "base",
      source: "base",
      volume1h: 10000,
      swaps1h: 20,
      holderCount: 100,
      marketCap: 100000,
      priceChange1h: 20,
    },
  ]),
  fetchBaseActivityLanes: vi.fn().mockResolvedValue({
    generatedAt: Date.now(),
    merged: [
      {
        symbol: "BASE",
        name: "Base",
        address: "0x1",
        chain: "base",
        source: "base",
        volume1h: 10000,
        swaps1h: 20,
        holderCount: 100,
        marketCap: 100000,
        priceChange1h: 20,
      },
    ],
    lanes: {
      factoryPairs: [
        {
          symbol: "BASE",
          name: "Base",
          address: "0x1",
          chain: "base",
          source: "base",
          volume1h: 10000,
          swaps1h: 20,
          holderCount: 100,
          marketCap: 100000,
          priceChange1h: 20,
        },
      ],
      volumeBurst: [],
      smartWalletIn: [],
      xTagged: [],
    },
  }),
}));

vi.mock("../source-health.js", () => ({
  getSourceHealth: vi.fn(() => ({
    gmgn: {
      source: "gmgn",
      status: "healthy",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      consecutiveFailures: 0,
      nextRetryAt: null,
    },
    farcaster: {
      source: "farcaster",
      status: "healthy",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      consecutiveFailures: 0,
      nextRetryAt: null,
    },
    twitter: {
      source: "twitter",
      status: "healthy",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      consecutiveFailures: 0,
      nextRetryAt: null,
    },
    base: {
      source: "base",
      status: "healthy",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      consecutiveFailures: 0,
      nextRetryAt: null,
    },
    zora: {
      source: "zora",
      status: "healthy",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      consecutiveFailures: 0,
      nextRetryAt: null,
    },
  })),
  sourceHealth: {
    touch: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
  },
}));

vi.mock("../telegram.js", () => ({
  sendThrottledMessage: vi.fn().mockResolvedValue(null),
}));

describe("runScreenerCycle", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { getSourceHealth } = await import("../source-health.js");
    vi.mocked(getSourceHealth).mockReturnValue({
      gmgn: {
        source: "gmgn",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      farcaster: {
        source: "farcaster",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      twitter: {
        source: "twitter",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      base: {
        source: "base",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
    });
  });

  it("calls runAgent with SCREENER role and returns result", async () => {
    const { runAgent } = await import("../agent.js");
    const { runScreenerCycle } = await import("./screener.js");
    const result = await runScreenerCycle();
    expect(runAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "SCREENER",
        userMessage: expect.stringContaining("get_base_flow"),
        model: expect.any(String),
      }),
    );

    const screenerPrompt = vi.mocked(runAgent).mock.calls[0]?.[0]?.userMessage ?? "";
    expect(screenerPrompt.indexOf("get_base_flow")).toBeGreaterThanOrEqual(0);
    expect(screenerPrompt.indexOf("fetch_trending_tokens")).toBeGreaterThanOrEqual(0);
    expect(screenerPrompt.indexOf("get_base_flow")).toBeLessThan(
      screenerPrompt.indexOf("fetch_trending_tokens"),
    );
    expect(screenerPrompt).toContain("xSignalSource");
    expect(screenerPrompt).toContain("laneSummary");
    expect(screenerPrompt).toContain("xSignalSource");
    expect(screenerPrompt).toContain("smartWalletIn");
    expect(screenerPrompt).toContain("notify_telegram");
    expect(result).toContain("Screener cycle complete");
  });

  it("skips LLM when no actionable signals exist", async () => {
    const { runAgent } = await import("../agent.js");
    const { fetchBaseActivityLanes } = await import("../discovery/base/ecosystem.js");
    const { getSourceHealth } = await import("../source-health.js");
    const { sendThrottledMessage } = await import("../telegram.js");
    vi.mocked(runAgent).mockClear();
    vi.mocked(fetchBaseActivityLanes).mockResolvedValueOnce({
      generatedAt: Date.now(),
      merged: [],
      lanes: { factoryPairs: [], volumeBurst: [], smartWalletIn: [], xTagged: [] },
    });
    vi.mocked(getSourceHealth).mockReturnValueOnce({
      gmgn: {
        source: "gmgn",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
      farcaster: {
        source: "farcaster",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
      twitter: {
        source: "twitter",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
      base: {
        source: "base",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
    });

    const { runScreenerCycle } = await import("./screener.js");
    const result = await runScreenerCycle();

    expect(result).toContain("Skipped screener cycle");
    expect(runAgent).not.toHaveBeenCalled();
    expect(sendThrottledMessage).not.toHaveBeenCalled();
  });

  it("throttles repeated no-actionable preflight notifications", async () => {
    const { runAgent } = await import("../agent.js");
    const { fetchBaseActivityLanes } = await import("../discovery/base/ecosystem.js");
    const { getSourceHealth } = await import("../source-health.js");
    const { sendThrottledMessage } = await import("../telegram.js");
    vi.mocked(runAgent).mockClear();
    vi.mocked(fetchBaseActivityLanes).mockResolvedValue({
      generatedAt: Date.now(),
      merged: [],
      lanes: { factoryPairs: [], volumeBurst: [], smartWalletIn: [], xTagged: [] },
    });
    vi.mocked(getSourceHealth).mockReturnValue({
      gmgn: {
        source: "gmgn",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
      farcaster: {
        source: "farcaster",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
      twitter: {
        source: "twitter",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
      base: {
        source: "base",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "cooldown",
        consecutiveFailures: 1,
        nextRetryAt: Date.now() + 60_000,
      },
    });

    const { runScreenerCycle } = await import("./screener.js");
    await runScreenerCycle();
    await runScreenerCycle();

    expect(runAgent).not.toHaveBeenCalled();
    expect(sendThrottledMessage).not.toHaveBeenCalled();
  });

  it("still runs LLM when base/social are empty but cross-chain discovery sources remain available", async () => {
    const { runAgent } = await import("../agent.js");
    const { fetchBaseActivityLanes } = await import("../discovery/base/ecosystem.js");
    const { getSourceHealth } = await import("../source-health.js");
    vi.mocked(runAgent).mockClear();
    vi.mocked(fetchBaseActivityLanes).mockResolvedValueOnce({
      generatedAt: Date.now(),
      merged: [],
      lanes: { factoryPairs: [], volumeBurst: [], smartWalletIn: [], xTagged: [] },
    });
    vi.mocked(getSourceHealth).mockReturnValueOnce({
      gmgn: {
        source: "gmgn",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      farcaster: {
        source: "farcaster",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "quota",
        consecutiveFailures: 2,
        nextRetryAt: Date.now() + 60_000,
      },
      twitter: {
        source: "twitter",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "quota",
        consecutiveFailures: 2,
        nextRetryAt: Date.now() + 60_000,
      },
      base: {
        source: "base",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "healthy",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
    });

    const { runScreenerCycle } = await import("./screener.js");
    await runScreenerCycle();

    expect(runAgent).toHaveBeenCalled();
  });
});
