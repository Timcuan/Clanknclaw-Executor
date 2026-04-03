import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFetch } = vi.hoisted(() => ({
  mockFetch: vi.fn(),
}));

describe("relay client", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("returns disabled when relay mode is off", async () => {
    const { fetchRelayShortlist } = await import("./relay-client.js");

    const result = await fetchRelayShortlist({
      env: {},
      fetchImpl: mockFetch,
      now: 1_711_785_600_000,
    });

    expect(result).toEqual(expect.objectContaining({ status: "disabled", payload: null }));
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches relay shortlist with auth header", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        version: 1,
        generatedAt: 1_711_785_600_000,
        expiresAt: 1_711_785_900_000,
        collector: "cloudflare-relay",
        sourceHealth: {
          gmgn: "degraded",
          dexscreener: "healthy",
          geckoterminal: "healthy",
          twitter: "idle",
        },
        candidates: [
          {
            chain: "solana",
            address: "token-address",
            symbol: "TOKEN",
            name: "Token",
            volume1h: 12_000,
            swaps1h: 34,
            holderCount: 120,
            marketCap: 180_000,
            priceChange1h: 0,
            source: "geckoterminal",
          },
        ],
      }),
    });

    const { fetchRelayShortlist } = await import("./relay-client.js");
    const result = await fetchRelayShortlist({
      env: {
        EXECUTOR_RELAY_ENABLED: "true",
        EXECUTOR_RELAY_URL: "https://relay.example/shortlist",
        EXECUTOR_RELAY_KEY: "relay-secret",
      },
      fetchImpl: mockFetch,
      now: 1_711_785_700_000,
    });

    expect(result.status).toBe("success");
    expect(result.payload?.candidates[0]?.symbol).toBe("TOKEN");
    expect(mockFetch).toHaveBeenCalledWith(
      "https://relay.example/shortlist",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-executor-relay-key": "relay-secret",
        }),
      }),
    );
  });

  it("rejects stale relay payloads", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        version: 1,
        generatedAt: 1_711_785_600_000,
        expiresAt: 1_711_785_650_000,
        collector: "cloudflare-relay",
        sourceHealth: {
          gmgn: "degraded",
          dexscreener: "healthy",
          geckoterminal: "healthy",
          twitter: "idle",
        },
        candidates: [],
      }),
    });

    const { fetchRelayShortlist } = await import("./relay-client.js");
    const result = await fetchRelayShortlist({
      env: {
        EXECUTOR_RELAY_ENABLED: "1",
        EXECUTOR_RELAY_URL: "https://relay.example/shortlist",
      },
      fetchImpl: mockFetch,
      now: 1_711_785_700_000,
    });

    expect(result.status).toBe("stale");
    expect(result.payload).toBeNull();
  });

  it("returns http_error on non-200 responses", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => "service unavailable",
    });

    const { fetchRelayShortlist } = await import("./relay-client.js");
    const result = await fetchRelayShortlist({
      env: {
        EXECUTOR_RELAY_ENABLED: "true",
        EXECUTOR_RELAY_URL: "https://relay.example/shortlist",
      },
      fetchImpl: mockFetch,
      now: 1_711_785_700_000,
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "http_error",
        httpStatus: 503,
        payload: null,
      }),
    );
  });

  it("returns network_error on fetch failures", async () => {
    mockFetch.mockRejectedValue(new Error("connect timeout"));

    const { fetchRelayShortlist } = await import("./relay-client.js");
    const result = await fetchRelayShortlist({
      env: {
        EXECUTOR_RELAY_ENABLED: "true",
        EXECUTOR_RELAY_URL: "https://relay.example/shortlist",
        EXECUTOR_RELAY_TIMEOUT_MS: "3500",
      },
      fetchImpl: mockFetch,
      now: 1_711_785_700_000,
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: "network_error",
        payload: null,
        error: expect.stringMatching(/timeout/i),
      }),
    );
    expect(mockFetch).toHaveBeenCalledWith(
      "https://relay.example/shortlist",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });
});
