import { describe, expect, it } from "vitest";

describe("relay contract", () => {
  it("parses a valid shortlist payload", async () => {
    const { RelayResponseSchema } = await import("./relay-contract.js");

    const parsed = RelayResponseSchema.parse({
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
          originEvidence: ["gmgn", "geckoterminal"],
          signalTimestamp: 1_711_785_600_000,
        },
      ],
    });

    expect(parsed.collector).toBe("cloudflare-relay");
    expect(parsed.candidates[0]).toEqual(
      expect.objectContaining({
        symbol: "TOKEN",
        source: "geckoterminal",
      }),
    );
  });

  it("rejects malformed candidates", async () => {
    const { RelayResponseSchema } = await import("./relay-contract.js");

    expect(() =>
      RelayResponseSchema.parse({
        version: 1,
        generatedAt: 1_711_785_600_000,
        expiresAt: 1_711_785_900_000,
        collector: "cloudflare-relay",
        sourceHealth: {
          gmgn: "healthy",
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
            volume1h: "bad-volume",
            swaps1h: 34,
            holderCount: 120,
            marketCap: 180_000,
            priceChange1h: 0,
            source: "geckoterminal",
          },
        ],
      }),
    ).toThrow();
  });

  it("preserves source health shape", async () => {
    const { RelaySourceHealthSchema } = await import("./relay-contract.js");

    const sourceHealth = RelaySourceHealthSchema.parse({
      gmgn: "degraded",
      dexscreener: "healthy",
      geckoterminal: "healthy",
      twitter: "idle",
    });

    expect(sourceHealth).toEqual({
      gmgn: "degraded",
      dexscreener: "healthy",
      geckoterminal: "healthy",
      twitter: "idle",
    });
  });

  it("marks stale payloads as stale", async () => {
    const { getRelayFreshnessState, parseFreshRelayPayload } = await import("./relay-contract.js");

    const payload = {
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
      candidates: [],
    };

    expect(getRelayFreshnessState(payload, 1_711_786_000_000)).toBe("stale");
    expect(() => parseFreshRelayPayload(payload, 1_711_786_000_000)).toThrow(/stale/i);
  });
});
