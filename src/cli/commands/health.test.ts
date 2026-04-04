import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockConsoleLog } = vi.hoisted(() => ({
  mockConsoleLog: vi.spyOn(console, "log").mockImplementation(() => {}),
}));

vi.mock("../../wallet.js", () => ({
  getSignerWallet: vi.fn(() => "0x67F400cfd041a848175Ee30B76Af4F182AcE8E72"),
  getCanonicalOurWallet: vi.fn(() => "0x67F400cfd041a848175Ee30B76Af4F182AcE8E72"),
  getEthBalance: vi.fn(async () => "1.23"),
}));

vi.mock("../../agent-control.js", () => ({
  loadPersistedAgentControlStatus: vi.fn(async () => ({
    initialized: true,
    agents: {
      screener: {
        enabled: true,
        intervalMs: 300_000,
        lastRunAt: null,
        nextRunAt: null,
        scheduledAction: null,
      },
      manager: {
        enabled: false,
        intervalMs: 300_000,
        lastRunAt: null,
        nextRunAt: null,
        scheduledAction: null,
      },
    },
  })),
}));

vi.mock("../../source-health.js", () => ({
  getSourceHealth: vi.fn(() => ({
    gmgn: {
      source: "gmgn",
      status: "cooldown",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: "403",
      consecutiveFailures: 1,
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
      status: "degraded",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: "missing proxy",
      consecutiveFailures: 1,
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

vi.mock("../../runtime-health.js", () => ({
  loadRuntimeHealthSnapshot: vi.fn(async () => ({
    updatedAt: 123,
    telegram: {
      status: "ready",
      lastError: null,
      lastStartedAt: 120,
    },
    relay: {
      enabled: true,
      status: "healthy",
      lastAttemptAt: 122,
      lastSuccessAt: 123,
      lastError: null,
      lastLatencyMs: null,
    },
    sources: {
      gmgn: {
        source: "gmgn",
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "403",
        consecutiveFailures: 1,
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
        status: "cooldown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: "rate limit",
        consecutiveFailures: 1,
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
    },
  })),
}));

describe("healthCli", () => {
  beforeEach(() => {
    mockConsoleLog.mockClear();
    process.env.PRIVATE_KEY = "0x264891ee0dfc57b8eea157b83aa05ff18a4a73a37762fbe0584fe29b542d2991";
    process.env.OUR_WALLET = "0xf13baF04ECA0E0Cbbdf844C1B095fA6871C92023";
    process.env.ALCHEMY_RPC = "https://example-rpc";
    process.env.OPENROUTER_API_KEY = "or-key";
    process.env.PINATA_JWT = "pinata";
    process.env.TELEGRAM_BOT_TOKEN = "test:token";
    process.env.TELEGRAM_CHAT_ID = "1558397457";
    delete process.env.TWITTERAPI_IO_KEY;
  });

  it("prints a healthy runtime summary in json", async () => {
    const { healthCli } = await import("./health.js");
    await healthCli({ json: true });

    const payload = JSON.parse(String(mockConsoleLog.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;
    expect(payload.ok).toBe(true);
    expect(payload.telegram).toEqual(expect.objectContaining({ configured: true }));
    expect(payload.relay).toEqual(expect.objectContaining({ enabled: true, status: "healthy" }));
    expect(payload.runtime).toEqual(expect.objectContaining({ screener: "running" }));
    expect(payload.sources).toEqual(
      expect.objectContaining({ twitter: "cooldown", gmgn: "cooldown" }),
    );
  });

  it("prints unknown source status when runtime health snapshot has no sources yet", async () => {
    const { loadRuntimeHealthSnapshot } = await import("../../runtime-health.js");
    vi.mocked(loadRuntimeHealthSnapshot).mockResolvedValueOnce({
      updatedAt: 123,
      telegram: {
        status: "ready",
        lastError: null,
        lastStartedAt: 120,
      },
      relay: {
        enabled: false,
        status: "disabled",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        lastLatencyMs: null,
      },
      sources: null,
    });

    const { healthCli } = await import("./health.js");
    await healthCli({ json: true });

    const payload = JSON.parse(String(mockConsoleLog.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;
    expect(payload.relay).toEqual(expect.objectContaining({ status: "disabled" }));
    expect(payload.sources).toEqual({});
  });

  it("reports failure when telegram authorization is incomplete", async () => {
    delete process.env.TELEGRAM_CHAT_ID;
    const { healthCli } = await import("./health.js");
    await healthCli({ json: true });

    const payload = JSON.parse(String(mockConsoleLog.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;
    expect(payload.ok).toBe(false);
    expect(payload.telegram).toEqual(expect.objectContaining({ authorized: false }));
  });
});
