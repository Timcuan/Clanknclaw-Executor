import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSourceHealth } = vi.hoisted(() => ({
  mockGetSourceHealth: vi.fn(),
}));

vi.mock("../source-health.js", () => ({
  getSourceHealth: mockGetSourceHealth,
  sourceHealth: {
    touch: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
  },
}));

describe("get_source_health tool", () => {
  beforeEach(() => {
    mockGetSourceHealth.mockReset();
    mockGetSourceHealth.mockReturnValue({
      gmgn: {
        source: "gmgn",
        status: "cooldown",
        lastError: "403",
        consecutiveFailures: 2,
        lastAttemptAt: 1,
        lastSuccessAt: null,
        nextRetryAt: 2,
      },
      farcaster: {
        source: "farcaster",
        status: "healthy",
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      twitter: {
        source: "twitter",
        status: "healthy",
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      base: {
        source: "base",
        status: "healthy",
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
      zora: {
        source: "zora",
        status: "healthy",
        lastAttemptAt: 1,
        lastSuccessAt: 1,
        lastError: null,
        consecutiveFailures: 0,
        nextRetryAt: null,
      },
    });
  });

  it("returns current source health snapshot", async () => {
    const { executeTool } = await import("./executor.js");
    const result = await executeTool("get_source_health", {});

    expect(result).toEqual(
      expect.objectContaining({
        gmgn: expect.objectContaining({ status: "cooldown" }),
        farcaster: expect.objectContaining({ status: "healthy" }),
      }),
    );
  });
});
