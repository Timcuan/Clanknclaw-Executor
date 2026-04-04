// src/telegram.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSendMessage,
  mockSetMyCommands,
  mockLaunch,
  mockCommand,
  mockPersistRuntimeHealthSnapshot,
  mockGetAgentControlAction,
  mockSetAgentControlAction,
} = vi.hoisted(() => ({
  mockSendMessage: vi.fn().mockResolvedValue({ message_id: 1 }),
  mockSetMyCommands: vi.fn().mockResolvedValue(undefined),
  mockLaunch: vi.fn().mockResolvedValue(undefined),
  mockCommand: vi.fn(),
  mockPersistRuntimeHealthSnapshot: vi.fn().mockResolvedValue(undefined),
  mockGetAgentControlAction: vi.fn(() => ({
    initialized: true,
    agents: {
      screener: {
        enabled: true,
        intervalMs: 300000,
        lastRunAt: null,
        nextRunAt: null,
        scheduledAction: null,
      },
      manager: {
        enabled: false,
        intervalMs: 1800000,
        lastRunAt: null,
        nextRunAt: null,
        scheduledAction: null,
      },
    },
  })),
  mockSetAgentControlAction: vi
    .fn()
    .mockResolvedValue({ scheduledFor: "2026-03-30T10:00:00.000Z" }),
}));

// Mock telegraf before importing telegram
vi.mock("telegraf", () => {
  class MockTelegraf {
    telegram = { sendMessage: mockSendMessage, setMyCommands: mockSetMyCommands };
    command = mockCommand;
    action = vi.fn();
    on = vi.fn();
    launch = mockLaunch;
    stop = vi.fn();
  }
  return {
    Telegraf: MockTelegraf,
    Markup: {
      inlineKeyboard: vi.fn().mockReturnValue({ reply_markup: {} }),
      button: { callback: vi.fn(), url: vi.fn() },
    },
  };
});

vi.mock("./runtime-health.js", () => ({
  loadRuntimeHealthSnapshot: vi.fn().mockResolvedValue(null),
  persistRuntimeHealthSnapshot: mockPersistRuntimeHealthSnapshot,
}));

vi.mock("./control/actions/admin.js", () => ({
  getAgentControlAction: mockGetAgentControlAction,
  setAgentControlAction: mockSetAgentControlAction,
}));

describe("Telegram", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.resetModules();
    process.env.TELEGRAM_BOT_TOKEN = "test:token";
    process.env.TELEGRAM_CHAT_ID = "123456";
    mockSendMessage.mockClear();
    mockSetMyCommands.mockClear();
    mockLaunch.mockReset();
    mockLaunch.mockResolvedValue(undefined);
    mockCommand.mockClear();
    mockPersistRuntimeHealthSnapshot.mockClear();
    mockGetAgentControlAction.mockClear();
    mockSetAgentControlAction.mockClear();
  });

  it("sendMessage sends to configured chat", async () => {
    const { sendMessage } = await import("./telegram.js");
    await sendMessage("Test notification");
    expect(mockSendMessage).toHaveBeenCalledWith("123456", "Test notification", expect.anything());
  });

  it("sendDeployNotification sends structured message with inline keyboard", async () => {
    const { sendDeployNotification } = await import("./telegram.js");
    await sendDeployNotification({
      name: "HypeToken",
      symbol: "HYPE",
      address: "0x1234",
      txHash: "0xabcd",
      trackedWallet: "Base Whale Alpha",
      sourceChain: "solana",
      signal: "gmgn_volume_spike",
    });
    expect(mockSendMessage).toHaveBeenCalled();
    const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
    expect(msgText).toContain("HYPE");
    expect(msgText).toContain("DEPLOYED");
  });

  it("sendMessage returns null when bot token not set", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    const { sendMessage } = await import("./telegram.js");
    const result = await sendMessage("Test");
    expect(result).toBeNull();
  });

  it("sendPreferenceChangeNotification renders a formatted card", async () => {
    const { sendPreferenceChangeNotification } = await import("./telegram.js");
    await sendPreferenceChangeNotification("FEE SETTINGS UPDATED", [
      "Mode: dynamic",
      "Range: 1% - 10%",
    ]);
    const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
    expect(msgText).toContain("⚙️ FEE SETTINGS UPDATED");
    expect(msgText).toContain("Range: 1% - 10%");
  });

  it("renders source status cards consistently", async () => {
    const { renderSourceHealthCard } = await import("./telegram-format.js");
    const text = renderSourceHealthCard({
      gmgn: {
        source: "gmgn",
        status: "cooldown",
        lastError: "403 forbidden",
        consecutiveFailures: 2,
        lastAttemptAt: 1,
        lastSuccessAt: null,
        nextRetryAt: 2,
      },
      twitter: {
        source: "twitter",
        status: "degraded",
        lastError: "missing api key",
        consecutiveFailures: 1,
        lastAttemptAt: 1,
        lastSuccessAt: null,
        nextRetryAt: null,
      },
      farcaster: {
        source: "farcaster",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        nextRetryAt: null,
      },
      base: {
        source: "base",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "healthy",
        lastError: null,
        consecutiveFailures: 0,
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        nextRetryAt: null,
      },
    });

    expect(text).toContain("SOURCE HEALTH");
    expect(text).toContain("GMGN");
    expect(text).toContain("cooldown");
    expect(text).toContain("TWITTER");
  });

  it("renders base flow cards consistently", async () => {
    const { renderBaseFlowCard } = await import("./telegram-format.js");
    const text = renderBaseFlowCard({
      factories: ["bankr"],
      laneSummary: {
        newPair: 1,
        volumeBurst: 1,
        smartWalletIn: 0,
        xTagged: 1,
      },
      candidates: [
        {
          symbol: "BNKR",
          baseFitScore: 88,
          freshnessScore: 94,
          launchStyle: "fair_launch",
        },
      ],
    });
    expect(text).toContain("BASE FLOW");
    expect(text).toContain("BNKR");
    expect(text).toContain("new_pair");
  });

  it("starts telegram polling and registers slash commands", async () => {
    const { startTelegramBot } = await import("./telegram.js");

    await startTelegramBot();

    expect(mockSetMyCommands).toHaveBeenCalledTimes(1);
    expect(mockLaunch).toHaveBeenCalledTimes(1);
    const registeredNames = mockCommand.mock.calls.map((call) => call[0]);
    expect(registeredNames).toEqual(
      expect.arrayContaining([
        "start",
        "help",
        "status",
        "health",
        "tokens",
        "alltokens",
        "earnings",
        "screen",
        "claim",
        "wallets",
        "sources",
        "baseflow",
        "candidates",
        "agents",
        "pauseagent",
        "resumeagent",
        "stopagent",
        "runagent",
        "scheduleagent",
        "setinterval",
        "config",
        "deployprefs",
        "setdeployerpk",
        "resetdeployerpk",
        "setadmin",
        "setrecipient",
        "setfees",
        "quiethours",
        "briefing",
        "quietnotif",
        "resetwallet",
      ]),
    );
  });

  it("handles telegram polling startup failures without throwing", async () => {
    vi.useFakeTimers();
    mockLaunch
      .mockRejectedValueOnce(new TypeError("Attempted to assign to readonly property."))
      .mockResolvedValueOnce(undefined);

    const { startTelegramBot } = await import("./telegram.js");
    await startTelegramBot();

    await vi.runAllTicks();
    expect(mockLaunch).toHaveBeenCalledTimes(1);
  });

  it("does not schedule retry for permanent telegram launch errors", async () => {
    vi.useFakeTimers();
    mockLaunch.mockRejectedValueOnce(new Error("permanent failure"));

    const { startTelegramBot } = await import("./telegram.js");
    await startTelegramBot();
    await vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(mockLaunch).toHaveBeenCalledTimes(1);
    expect(mockPersistRuntimeHealthSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        telegram: expect.objectContaining({
          status: "failed",
        }),
      }),
    );
    expect(mockPersistRuntimeHealthSnapshot).not.toHaveBeenCalledWith(
      expect.objectContaining({
        telegram: expect.objectContaining({
          status: "ready",
        }),
      }),
    );
  });

  it("routes telegram agent-control commands through shared admin actions", async () => {
    const { startTelegramBot } = await import("./telegram.js");
    await startTelegramBot();

    const commandHandlers = new Map(
      mockCommand.mock.calls.map((call) => [
        call[0] as string,
        call[1] as (ctx: {
          chat?: { id?: number };
          message: { text: string };
          reply: (text: string, extra?: unknown) => Promise<void>;
        }) => Promise<void>,
      ]),
    );
    const reply = vi.fn().mockResolvedValue(undefined);

    await commandHandlers.get("pauseagent")?.({
      chat: { id: 123456 },
      message: { text: "/pauseagent screener" },
      reply,
    });
    await commandHandlers.get("scheduleagent")?.({
      chat: { id: 123456 },
      message: { text: "/scheduleagent start manager 10:00" },
      reply,
    });

    expect(mockSetAgentControlAction).toHaveBeenCalledWith({
      target: "screener",
      action: "pause",
    });
    expect(mockSetAgentControlAction).toHaveBeenCalledWith({
      target: "manager",
      action: "schedule_start",
      at: "10:00",
    });
  });

  describe("verbose notification cards", () => {
    it("notifyScreenerStart sends a message containing run number and sources", async () => {
      const { notifyScreenerStart } = await import("./telegram.js");
      await notifyScreenerStart({ runNumber: 1, sources: ["gmgn", "twitter"], candidateCount: 5 });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("Run #1");
      expect(msgText).toContain("gmgn, twitter");
      expect(msgText).toContain("Candidates queued: 5");
    });

    it("notifyScreenerCandidates sends a message listing candidates and deploy count", async () => {
      const { notifyScreenerCandidates } = await import("./telegram.js");
      await notifyScreenerCandidates({
        candidates: [
          { symbol: "BNKR", verdict: "deploy", signalScore: 88, sourceChain: "base" },
          { symbol: "UGOR", verdict: "skip", sourceChain: "solana" },
        ],
        deployCount: 1,
      });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("BNKR");
      expect(msgText).toContain("[88]");
      expect(msgText).toContain("→ Deploying: 1");
    });

    it("notifyDeployAttempt sends a message with token details", async () => {
      const { notifyDeployAttempt } = await import("./telegram.js");
      await notifyDeployAttempt({ symbol: "TEST", name: "TestToken", sourceChain: "solana", targetMarketCap: 50000 });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("$TEST");
      expect(msgText).toContain("50,000");
    });

    it("notifyDeployResult sends success card with address and tx hash", async () => {
      const { notifyDeployResult } = await import("./telegram.js");
      await notifyDeployResult({
        success: true,
        symbol: "WIN",
        address: "0xdeadbeef",
        txHash: "0xabcdef1234567890abcd",
      });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("✅");
      expect(msgText).toContain("$WIN");
      expect(msgText).toContain("0xdeadbeef");
    });

    it("notifyDeployResult sends failure card with error message", async () => {
      const { notifyDeployResult } = await import("./telegram.js");
      await notifyDeployResult({ success: false, symbol: "FAIL", error: "insufficient funds" });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("❌");
      expect(msgText).toContain("insufficient funds");
    });

    it("notifyFeeClaim sends a message with ETH amounts", async () => {
      const { notifyFeeClaim } = await import("./telegram.js");
      await notifyFeeClaim({ symbol: "BNKR", address: "0x1234567890ab", feesClaimedETH: 0.001234, totalFeesETH: 0.005678 });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("$BNKR");
      expect(msgText).toContain("0.001234 ETH");
      expect(msgText).toContain("0x1234567890");
    });

    it("notifyManagerSummary sends a message with cycle and fee stats", async () => {
      const { notifyManagerSummary } = await import("./telegram.js");
      await notifyManagerSummary({ cycleNumber: 42, activeTokens: 3, deadTokens: 7, totalFeesETH: 0.123456, claimedThisCycle: 0.001 });
      expect(mockSendMessage).toHaveBeenCalled();
      const [, msgText] = mockSendMessage.mock.calls[0] as [string, string];
      expect(msgText).toContain("Cycle #42");
      expect(msgText).toContain("Active: 3 | Dead: 7");
      expect(msgText).toContain("0.123456 ETH");
    });
  });
});
