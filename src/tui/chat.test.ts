import { describe, expect, it, vi } from "vitest";
import { handleChatCommand } from "./chat.js";

describe("handleChatCommand", () => {
  it("dispatches a run agent command when a valid agent name is provided", async () => {
    const mockRunAgent = vi.fn().mockResolvedValue("agent started");

    const result = await handleChatCommand(
      "run screener",
      {
        generatedAt: Date.now(),
        relay: {
          enabled: true,
          runtime: {
            enabled: true,
            status: "healthy",
            lastAttemptAt: null,
            lastSuccessAt: null,
            lastError: null,
            lastLatencyMs: 0,
          },
        },
        telegram: { status: "ready", lastError: null, lastStartedAt: null },
        sources: {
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
            status: "idle",
            lastAttemptAt: null,
            lastSuccessAt: null,
            lastError: null,
            consecutiveFailures: 0,
            nextRetryAt: null,
          },
        },
        agentControl: {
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
              enabled: true,
              intervalMs: 1_800_000,
              lastRunAt: null,
              nextRunAt: null,
              scheduledAction: null,
            },
          },
        },
        wallet: {
          signerWallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          signerPrivateKeyConfigured: false,
          canonicalWallet: "0x9999999999999999999999999999999999999999",
          tokenAdmin: "0x9999999999999999999999999999999999999999",
          feeRecipient: "0x9999999999999999999999999999999999999999",
          overrides: {},
        },
        deployPreferences: {
          signerWallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          signerPrivateKeyConfigured: false,
          canonicalWallet: "0x9999999999999999999999999999999999999999",
          tokenAdmin: "0x9999999999999999999999999999999999999999",
          feeRecipient: "0x9999999999999999999999999999999999999999",
          deployment: {
            fees: { type: "static", clankerFeePercent: 10, pairedFeePercent: 10 },
            minEthReserve: 0.05,
            defaultMarketCapEth: 10,
            vanityAddress: false,
          },
          operations: {
            quietHoursEnabled: false,
            quietHoursStart: "22:00",
            quietHoursEnd: "06:00",
            morningBriefingEnabled: true,
            morningBriefingTime: "07:00",
            notificationLevel: "info",
          },
        },
        eventFeed: [],
        discovery: {
          base: {
            factories: ["clanker"],
            laneSummary: { newPair: 0, volumeBurst: 0, smartWalletIn: 0, xTagged: 0 },
            topSymbols: [],
            topCandidates: [],
          },
          crosschain: { topSymbols: [], topCandidates: [] },
          copycat: { topSymbols: [], topCandidates: [] },
        },
        recentDecisions: [],
      },
      { runAgent: mockRunAgent },
    );

    expect(mockRunAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "GENERAL",
        userMessage: expect.stringContaining("run screener"),
      }),
    );
    expect(result).toEqual({ role: "assistant", content: "agent started" });
  });
});
