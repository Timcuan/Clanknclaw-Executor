import { describe, expect, it, vi } from 'vitest'
import type { TrackedWallet, TrendingToken } from '../types.js'
import { buildBaseFlowPayloadFromSignals, buildBaseOpportunityBoardFromSignals } from '../discovery/base/opportunity-engine.js'

const { mockFetchBaseSource, mockAnalyzeContract } = vi.hoisted(() => ({
  mockFetchBaseSource: vi.fn().mockResolvedValue(null),
  mockAnalyzeContract: vi.fn().mockReturnValue({ isVerified: true, hasMint: false, hasTax: false, hasBlacklist: false }),
}))

vi.mock('../contract-extractor.js', () => ({
  fetchBaseSource: mockFetchBaseSource,
}))

vi.mock('../contract-analyzer.js', () => ({
  analyzeContract: mockAnalyzeContract,
}))

const trackedWallets: TrackedWallet[] = [
  {
    address: '0xaaa0000000000000000000000000000000000001',
    label: 'Alpha Wallet',
    category: 'base_whale',
    tags: ['meme', 'base'],
    lastUsed: 0,
    usageCount: 0,
  },
]

describe('buildBaseOpportunityBoardFromSignals', () => {
  it('annotates deterministic Base lane fields and prioritizes strong factory candidates', async () => {
    const signals: TrendingToken[] = [
      {
        chain: 'base',
        address: '0x111',
        symbol: 'BNKR',
        name: 'Bankr Burst',
        volume1h: 18000,
        swaps1h: 42,
        holderCount: 120,
        marketCap: 150000,
        priceChange1h: 0,
        source: 'base',
        signalTimestamp: Date.now() - 2 * 60_000,
        themeTags: ['bankr', 'bankrbot', 'base_native', 'wallet:0xaaa0000000000000000000000000000000000001'],
      },
      {
        chain: 'base',
        address: '0x222',
        symbol: 'ZORA',
        name: 'Zora Slow',
        volume1h: 4000,
        swaps1h: 6,
        holderCount: 90,
        marketCap: 220000,
        priceChange1h: 0,
        source: 'base',
        signalTimestamp: Date.now() - 55 * 60_000,
        themeTags: ['zora', 'base_native'],
      },
    ]

    const board = await buildBaseOpportunityBoardFromSignals(signals, trackedWallets)

    expect(board[0]).toEqual(
      expect.objectContaining({
        symbol: 'BNKR',
        baseFactory: 'bankr',
        isNewPair: true,
        hasVolumeBurst: true,
        smartWalletIn: true,
        smartWalletMatches: ['Alpha Wallet'],
        xSignalSource: 'bankr',
        deployUrgency: 'immediate',
        signalTier: 'high',
      }),
    )
    expect(board[1]).toEqual(
      expect.objectContaining({
        symbol: 'ZORA',
        baseFactory: 'zora',
        smartWalletIn: false,
        deployUrgency: 'skip',
      }),
    )
  })

  it('ignores non-Base signals and unsupported factories', async () => {
    const signals: TrendingToken[] = [
      {
        chain: 'solana',
        address: '0x333',
        symbol: 'SOLX',
        name: 'Sol X',
        volume1h: 50000,
        swaps1h: 100,
        holderCount: 400,
        marketCap: 500000,
        priceChange1h: 0,
        source: 'gmgn',
      },
      {
        chain: 'base',
        address: '0x444',
        symbol: 'WEIRD',
        name: 'Weird Base',
        volume1h: 22000,
        swaps1h: 30,
        holderCount: 120,
        marketCap: 120000,
        priceChange1h: 0,
        source: 'base',
        signalTimestamp: Date.now() - 5 * 60_000,
        themeTags: ['unknown_factory'],
      },
    ]

    const board = await buildBaseOpportunityBoardFromSignals(signals, trackedWallets)
    expect(board).toEqual([])
  })

  it('builds a lane-aware Base flow payload', async () => {
    const signals: TrendingToken[] = [
      {
        chain: 'base',
        address: '0x111',
        symbol: 'BNKR',
        name: 'Bankr Burst',
        volume1h: 18000,
        swaps1h: 42,
        holderCount: 120,
        marketCap: 150000,
        priceChange1h: 0,
        source: 'base',
        signalTimestamp: Date.now() - 2 * 60_000,
        themeTags: ['bankr', 'bankrbot', 'base_native', 'wallet:0xaaa0000000000000000000000000000000000001'],
      },
    ]

    const payload = await buildBaseFlowPayloadFromSignals(signals, trackedWallets)
    expect(payload.candidates).toHaveLength(1)
    expect(payload.factories).toEqual(['bankr'])
    expect(payload.laneSummary).toEqual({
      newPair: 1,
      volumeBurst: 1,
      smartWalletIn: 1,
      xTagged: 1,
    })
  })
})
