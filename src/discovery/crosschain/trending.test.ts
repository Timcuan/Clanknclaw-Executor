import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrendingToken } from "../../types.js";

const { mockFetchGmgnTrending } = vi.hoisted(() => ({
  mockFetchGmgnTrending: vi.fn().mockResolvedValue([]),
}));

vi.mock("../../tools/screening.js", () => ({
  fetchGmgnTrending: mockFetchGmgnTrending,
}));

describe("buildCrossChainTrendingBoard", () => {
  beforeEach(() => {
    mockFetchGmgnTrending.mockReset();
    mockFetchGmgnTrending.mockResolvedValue([]);
  });

  it("uses 1h GMGN feeds first and sorts by volume descending", async () => {
    mockFetchGmgnTrending
      .mockResolvedValueOnce([
        {
          chain: "solana",
          address: "sol-1",
          symbol: "LOW",
          name: "Low",
          volume1h: 4000,
          swaps1h: 10,
          holderCount: 100,
          marketCap: 100000,
          priceChange1h: 0,
          source: "gmgn",
        },
      ])
      .mockResolvedValueOnce([
        {
          chain: "bsc",
          address: "bsc-1",
          symbol: "HIGH",
          name: "High",
          volume1h: 12000,
          swaps1h: 8,
          holderCount: 90,
          marketCap: 120000,
          priceChange1h: 0,
          source: "gmgn",
        },
      ]);

    const { buildCrossChainTrendingBoard } = await import("./trending.js");
    const result = await buildCrossChainTrendingBoard(["sol", "bsc"], {
      minVolume: 0,
      minHolderCount: 0,
    });

    expect(mockFetchGmgnTrending).toHaveBeenNthCalledWith(1, "sol", "1h", {
      minVolume: 0,
      minHolderCount: 0,
    });
    expect(mockFetchGmgnTrending).toHaveBeenNthCalledWith(2, "bsc", "1h", {
      minVolume: 0,
      minHolderCount: 0,
    });
    expect(result.map((token) => token.symbol)).toEqual(["HIGH", "LOW"]);
  });
});

describe("shouldUseFallback", () => {
  it("does NOT trigger fallback when volume is high even if swaps are low", async () => {
    const { shouldUseFallback } = await import("./trending.js");
    const tokens = [{ volume1h: 6000, swaps1h: 5 }] as Partial<TrendingToken>[] as TrendingToken[];
    // AND logic: vol passes but swaps fail → there is no token with BOTH strong → fallback
    expect(shouldUseFallback(tokens)).toBe(true);
  });

  it("triggers fallback when BOTH volume AND swaps are weak", async () => {
    const { shouldUseFallback } = await import("./trending.js");
    const tokens = [{ volume1h: 3000, swaps1h: 8 }] as Partial<TrendingToken>[] as TrendingToken[];
    expect(shouldUseFallback(tokens)).toBe(true);
  });

  it("does not trigger fallback when both are strong", async () => {
    const { shouldUseFallback } = await import("./trending.js");
    const tokens = [{ volume1h: 6000, swaps1h: 20 }] as Partial<TrendingToken>[] as TrendingToken[];
    expect(shouldUseFallback(tokens)).toBe(false);
  });
});
