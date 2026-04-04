import { describe, test, expect } from 'vitest'
import { computeDeployUrgency, computeSignalScore } from './candidate-enrichment.js'

const base = (overrides: object): any => ({
  volume1h: 6000,
  swaps1h: 20,
  holderCount: 60,
  source: 'gmgn',
  signalTier: 'medium',
  xSignalSource: undefined,
  themeTags: [],
  crossSourceCount: 2,
  marketCap: 100000,
  priceChange1h: 2,
  chain: 'solana',
  name: 'Test',
  symbol: 'TST',
  address: '0x123',
  ...overrides,
})

describe('computeDeployUrgency', () => {
  test('low bar path is removed — vol 1500 OR swaps 6 no longer gives review', () => {
    const token = base({ volume1h: 1500, swaps1h: 6 })
    expect(computeDeployUrgency(token)).toBe('skip')
  })

  test('review when vol >= 5000 AND swaps >= 15', () => {
    const token = base({ volume1h: 5500, swaps1h: 16 })
    expect(computeDeployUrgency(token)).toBe('review')
  })

  test('immediate when twitter signal present', () => {
    const token = base({ volume1h: 100, swaps1h: 1, holderCount: 5, source: 'twitter' })
    expect(computeDeployUrgency(token)).toBe('immediate')
  })

  test('immediate when xSignalSource is bankr', () => {
    const token = base({ xSignalSource: 'bankr' })
    expect(computeDeployUrgency(token)).toBe('immediate')
  })
})

describe('computeSignalScore penalties', () => {
  test('penalizes thin holders', () => {
    const withThinHolders = base({ holderCount: 30 })
    const withGoodHolders = base({ holderCount: 60 })
    const scoreThin = computeSignalScore(withThinHolders)
    const scoreGood = computeSignalScore(withGoodHolders)
    expect(scoreGood).toBeGreaterThan(scoreThin + 20) // -25 penalty for thin holders
  })

  test('penalizes single source with low volume', () => {
    const singleLow = base({ crossSourceCount: 1, volume1h: 3000 })
    const singleHigh = base({ crossSourceCount: 1, volume1h: 6000 })
    const scoreLow = computeSignalScore(singleLow)
    const scoreHigh = computeSignalScore(singleHigh)
    expect(scoreHigh).toBeGreaterThan(scoreLow + 25)
  })
})

describe('priceChange1h momentum bonus', () => {
  test('strong pump gets +20', () => {
    const pumping = base({ priceChange1h: 60 })
    const flat = base({ priceChange1h: 2 })
    expect(computeSignalScore(pumping)).toBeGreaterThan(computeSignalScore(flat) + 15)
  })

  test('fading price gets -15', () => {
    const fading = base({ priceChange1h: -15 })
    const flat = base({ priceChange1h: 2 })
    expect(computeSignalScore(fading)).toBeLessThan(computeSignalScore(flat) - 10)
  })
})

describe('buyRatio signal', () => {
  test('high buy pressure gets +15', () => {
    const bullish = base({ buyRatio: 0.8 })
    const neutral = base({ buyRatio: 0.5 })
    expect(computeSignalScore(bullish)).toBeGreaterThan(computeSignalScore(neutral) + 10)
  })
})
