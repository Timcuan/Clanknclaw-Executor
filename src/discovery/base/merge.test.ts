import { describe, test, expect } from 'vitest'
import { mergeCandidates } from './merge.js'

describe('mergeCandidates', () => {
  test('keeps holderCount as average, not max', () => {
    const a = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 100, signalTimestamp: 1000, signalScore: 50 } as any
    const b = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 200, signalTimestamp: 2000, signalScore: 80 } as any
    const merged = mergeCandidates(a, b)
    expect(merged.holderCount).toBe(150) // average
  })

  test('keeps higher signalScore', () => {
    const a = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 50, signalTimestamp: 1000, signalScore: 50 } as any
    const b = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 60, signalTimestamp: 2000, signalScore: 80 } as any
    const merged = mergeCandidates(a, b)
    expect(merged.signalScore).toBe(80)
  })

  test('unions riskFlags without duplication', () => {
    const a = { chain: 'base', address: '0x1', symbol: 'X', riskFlags: ['thin_holder_base'], signalTimestamp: 1000, signalScore: 50 } as any
    const b = { chain: 'base', address: '0x1', symbol: 'X', riskFlags: ['thin_holder_base', 'single_source_signal'], signalTimestamp: 2000, signalScore: 60 } as any
    const merged = mergeCandidates(a, b)
    expect(merged.riskFlags).toEqual(expect.arrayContaining(['thin_holder_base', 'single_source_signal']))
    expect(merged.riskFlags?.filter((f: string) => f === 'thin_holder_base')).toHaveLength(1)
  })
})
