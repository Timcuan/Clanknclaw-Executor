import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockFetchDexBoosts,
  mockFetchDexLatestProfiles,
  mockFetchGeckoTrending,
  mockFetchGmgnTrending,
} = vi.hoisted(() => ({
  mockFetchDexBoosts: vi.fn().mockResolvedValue([]),
  mockFetchDexLatestProfiles: vi.fn().mockResolvedValue([]),
  mockFetchGeckoTrending: vi.fn().mockResolvedValue([]),
  mockFetchGmgnTrending: vi.fn().mockResolvedValue([]),
}))

vi.mock('../../tools/screening.js', () => ({
  fetchGmgnTrending: mockFetchGmgnTrending,
  fetchDexscreenerBoosts: mockFetchDexBoosts,
  fetchDexscreenerLatestProfiles: mockFetchDexLatestProfiles,
  fetchGeckoTerminalTrending: mockFetchGeckoTrending,
}))

describe('buildCrossChainTrendingBoard', () => {
  beforeEach(() => {
    mockFetchDexBoosts.mockReset()
    mockFetchDexLatestProfiles.mockReset()
    mockFetchGeckoTrending.mockReset()
    mockFetchGmgnTrending.mockReset()
    mockFetchDexBoosts.mockResolvedValue([])
    mockFetchDexLatestProfiles.mockResolvedValue([])
    mockFetchGeckoTrending.mockResolvedValue([])
    mockFetchGmgnTrending.mockResolvedValue([])
  })

  it('uses 1h GMGN feeds first and sorts by volume descending', async () => {
    mockFetchGmgnTrending
      .mockResolvedValueOnce([
        {
          chain: 'solana',
          address: 'sol-1',
          symbol: 'LOW',
          name: 'Low',
          volume1h: 4000,
          swaps1h: 10,
          holderCount: 100,
          marketCap: 100000,
          priceChange1h: 0,
          source: 'gmgn',
        },
      ])
      .mockResolvedValueOnce([
        {
          chain: 'bsc',
          address: 'bsc-1',
          symbol: 'HIGH',
          name: 'High',
          volume1h: 12000,
          swaps1h: 8,
          holderCount: 90,
          marketCap: 120000,
          priceChange1h: 0,
          source: 'gmgn',
        },
      ])

    const { buildCrossChainTrendingBoard } = await import('./trending.js')
    const result = await buildCrossChainTrendingBoard(['sol', 'bsc'], { minVolume: 0, minHolderCount: 0 })

    expect(mockFetchGmgnTrending).toHaveBeenNthCalledWith(1, 'sol', '1h', { minVolume: 0, minHolderCount: 0 })
    expect(mockFetchGmgnTrending).toHaveBeenNthCalledWith(2, 'bsc', '1h', { minVolume: 0, minHolderCount: 0 })
    expect(result.map((token) => token.symbol)).toEqual(['HIGH', 'LOW'])
  })

  it('falls back to Dexscreener and Gecko when GMGN returns only weak results', async () => {
    mockFetchGmgnTrending.mockResolvedValue([
      {
        chain: 'solana',
        address: 'sol-weak',
        symbol: 'WEAK',
        name: 'Weak',
        volume1h: 500,
        swaps1h: 2,
        holderCount: 12,
        marketCap: 30000,
        priceChange1h: 0,
        source: 'gmgn',
      },
    ])
    mockFetchDexLatestProfiles.mockResolvedValue([
      {
        chain: 'solana',
        address: 'sol-fallback',
        symbol: 'FALL',
        name: 'Fallback',
        volume1h: 9000,
        swaps1h: 16,
        holderCount: 40,
        marketCap: 110000,
        priceChange1h: 0,
        source: 'dexscreener',
      },
    ])

    const { buildCrossChainTrendingBoard } = await import('./trending.js')
    const result = await buildCrossChainTrendingBoard(['sol'], { minVolume: 0, minHolderCount: 0 })

    expect(mockFetchDexLatestProfiles).toHaveBeenCalledWith('solana')
    expect(result.map((token) => token.symbol)).toContain('FALL')
  })
})
