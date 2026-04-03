import { describe, expect, it } from 'vitest'
import type { TrendingToken } from '../../types.js'
import { buildCopycatBoardFromCandidates, isExactMirrorCandidate } from './engine.js'

describe('copycat engine', () => {
  it('rejects base-native and metadata-thin candidates for exact mirror mode', () => {
    expect(
      isExactMirrorCandidate({
        chain: 'base',
        address: '0x1',
        symbol: 'BASE',
        name: 'Base Native',
        volume1h: 10000,
        swaps1h: 20,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: 'base',
        signalTier: 'high',
        selectionVerdict: 'front-run',
      }),
    ).toBe(false)

    expect(
      isExactMirrorCandidate({
        chain: 'solana',
        address: 'So111',
        symbol: 'MISS',
        name: 'Missing Image',
        volume1h: 15000,
        swaps1h: 30,
        holderCount: 90,
        marketCap: 140000,
        priceChange1h: 0,
        source: 'gmgn',
        signalTier: 'high',
        selectionVerdict: 'front-run',
      }),
    ).toBe(false)
  })

  it('keeps only exact-mirror-ready non-base candidates and annotates rationale', () => {
    const candidates: TrendingToken[] = [
      {
        chain: 'solana',
        address: 'So111',
        symbol: 'COPY',
        name: 'Copy Ready',
        volume1h: 22000,
        swaps1h: 42,
        holderCount: 120,
        marketCap: 240000,
        priceChange1h: 0,
        source: 'gmgn',
        signalTier: 'high',
        selectionVerdict: 'front-run',
        imageUrl: 'https://cdn.example.com/copy.png',
        description: 'A strong candidate',
      },
      {
        chain: 'bsc',
        address: '0xdead',
        symbol: 'THIN',
        name: 'Thin Meta',
        volume1h: 9000,
        swaps1h: 12,
        holderCount: 50,
        marketCap: 100000,
        priceChange1h: 0,
        source: 'dexscreener',
        signalTier: 'medium',
        selectionVerdict: 'watch',
      },
    ]

    const result = buildCopycatBoardFromCandidates(candidates)
    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'COPY',
        copycatReady: true,
        copycatRationale: expect.stringContaining('Exact mirror'),
      }),
    ])
  })
})
