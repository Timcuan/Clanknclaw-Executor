import { describe, expect, it, vi } from "vitest";
import { fetchFarcasterDeploySignals } from "./farcaster.js";

vi.mock("../discovery/shared/social-parser.js", () => ({
  batchExtractDeploymentParameters: vi.fn((texts: string[]) =>
    Promise.resolve(
      texts.map((text) => {
        if (text.includes("Just saying hi"))
          return { symbol: null, name: null, isDeploymentIntent: false, confidence: 0 };

        // Simple mock logic for test consistency
        let symbol = "TEST";
        if (text.includes("PEPE")) symbol = "PEPE";
        if (text.includes("NEO")) symbol = "NEO";
        if (text.includes("ALPH")) symbol = "ALPH";
        if (text.includes("BARK")) symbol = "BARK";
        if (text.includes("SSNC")) symbol = "SSNC";

        let name = "Test Token";
        if (text.includes("The Matrix")) name = "The Matrix";
        if (text.includes("Alpha Centauri")) name = "Alpha Centauri";
        if (text.includes("Good Boy")) name = "Good Boy";

        return { symbol, name, isDeploymentIntent: true, confidence: 0.9 };
      }),
    ),
  ),
}));

describe("farcaster tool", () => {
  it("extracts symbols and converts to TrendingTokens", async () => {
    // Mock the global fetch
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        result: {
          casts: [
            {
              hash: "0x123",
              text: "Hey @clanker deploy $TEST token",
              author: { fid: 123, username: "user" },
              timestamp: 1600000000,
            },
            {
              hash: "0x456",
              text: "@bankr deploy PEPE symbol",
              author: { fid: 456, username: "pepefan" },
              timestamp: 1600000001,
            },
          ],
        },
      }),
    });

    vi.stubGlobal("fetch", mockFetch);

    const signals = await fetchFarcasterDeploySignals();

    expect(signals).toBeDefined();
    expect(signals.length).toBeGreaterThanOrEqual(1);
    expect(signals[0]?.symbol).toBe("TEST");
    expect(signals[1]?.symbol).toBe("PEPE");
    expect(signals[0]?.isExplicitDeploySignal).toBe(true);
    expect(signals[0]?.address).toBe("farcaster:0x123");
  });

  it("filters casts without symbols", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        result: {
          casts: [
            {
              hash: "0x789",
              text: "Just saying hi to @clanker",
              author: { fid: 789 },
              timestamp: 1600000002,
            },
          ],
        },
      }),
    });

    vi.stubGlobal("fetch", mockFetch);

    const signals = await fetchFarcasterDeploySignals();
    expect(signals).toHaveLength(0);
  });

  it("correctly handles edge-case deploy request naming", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        result: {
          casts: [
            {
              hash: "edge-1",
              text: "@clankerdeploy I am launching a token called The Matrix with symbol NEO",
              author: { fid: 1 },
              timestamp: 1600000000,
            },
            {
              hash: "edge-2",
              text: "Hey @bankr deploy a token named Alpha Centauri with ticker ALPH",
              author: { fid: 1 },
              timestamp: 1600000000,
            },
            {
              hash: "edge-3",
              text: "@clanker create a token for my dog called Good Boy symbol is BARK",
              author: { fid: 1 },
              timestamp: 1600000000,
            },
            {
              hash: "edge-4",
              text: "lets go @bankr I need a new token, name it Super Sonic ticker SSNC",
              author: { fid: 1 },
              timestamp: 1600000000,
            },
          ],
        },
      }),
    });

    vi.stubGlobal("fetch", mockFetch);

    const signals = await fetchFarcasterDeploySignals();

    const symbols = signals.map((r) => r.symbol);
    const names = signals.map((r) => r.name);

    expect(symbols).toContain("NEO");
    expect(names).toContain("The Matrix");

    expect(symbols).toContain("ALPH");
    expect(names).toContain("Alpha Centauri");

    expect(symbols).toContain("BARK");
    expect(names).toContain("Good Boy");

    expect(symbols).toContain("SSNC");
  });
});
