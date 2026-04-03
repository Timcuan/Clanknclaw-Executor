import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockFetchDexscreenerTokenData,
  mockFetchGmgnTokenData,
  mockFetchBaseSource,
  mockFetchBscSource,
  mockFetchSolanaMetadata,
  mockAnalyzeContractSource,
  mockCreateEmptyAnalysis,
} = vi.hoisted(() => ({
  mockFetchDexscreenerTokenData: vi.fn().mockResolvedValue(null),
  mockFetchGmgnTokenData: vi.fn().mockResolvedValue(null),
  mockFetchBaseSource: vi.fn().mockResolvedValue(null),
  mockFetchBscSource: vi.fn().mockResolvedValue(null),
  mockFetchSolanaMetadata: vi.fn().mockResolvedValue(null),
  mockAnalyzeContractSource: vi.fn().mockReturnValue({ isVerified: false, hasMint: false, hasTax: false, hasBlacklist: false, isRenounced: false, features: [] }),
  mockCreateEmptyAnalysis: vi.fn().mockReturnValue({ isVerified: false, hasMint: false, hasTax: false, hasBlacklist: false, isRenounced: false, features: [] }),
}));

vi.mock("./tools/screening.js", () => ({
  fetchDexscreenerTokenData: mockFetchDexscreenerTokenData,
  fetchGmgnTokenData: mockFetchGmgnTokenData,
}));

vi.mock("./contract-extractor.js", () => ({
  fetchBaseSource: mockFetchBaseSource,
  fetchBscSource: mockFetchBscSource,
  fetchSolanaMetadata: mockFetchSolanaMetadata,
}));

vi.mock("./contract-analyzer.js", () => ({
  analyzeContractSource: mockAnalyzeContractSource,
  createEmptyAnalysis: mockCreateEmptyAnalysis,
}));

describe("resolveTokenMetadata", () => {
  beforeEach(() => {
    mockFetchDexscreenerTokenData.mockReset().mockResolvedValue(null);
    mockFetchGmgnTokenData.mockReset().mockResolvedValue(null);
    mockFetchBaseSource.mockReset().mockResolvedValue(null);
    mockFetchBscSource.mockReset().mockResolvedValue(null);
    mockFetchSolanaMetadata.mockReset().mockResolvedValue(null);
    mockAnalyzeContractSource.mockClear();
    mockCreateEmptyAnalysis.mockClear();
  });

  it("returns GMGN metadata for a chain hint when Dexscreener misses", async () => {
    mockFetchGmgnTokenData.mockResolvedValue({
      chain: "solana",
      address: "Gmgn111",
      symbol: "GMG",
      name: "GMGN Token",
      volume1h: 1200,
      swaps1h: 7,
      holderCount: 50,
      marketCap: 55_000,
      priceChange1h: 3,
      source: "gmgn",
    });

    const { resolveTokenMetadata } = await import("./metadata-resolver.js");
    const result = await resolveTokenMetadata("Gmgn111", "solana");

    expect(result).toEqual(expect.objectContaining({ symbol: "GMG", chain: "solana" }));
    expect(mockFetchGmgnTokenData).toHaveBeenCalledWith("solana", "Gmgn111");
  });
});
