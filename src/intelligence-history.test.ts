import { afterEach, beforeEach, describe, expect, it, test } from 'vitest'
import { rm } from 'node:fs/promises'
import type { MarketIntelligence } from './types.js'
import { IntelligenceHistory } from './intelligence-history.js'

const TEST_FILE = 'data/test-intelligence-history.json'

const intelligence: MarketIntelligence = {
  currentMeta: ['ai', 'base'],
  emergingMeta: ['stablecoin'],
  nextWaveHypotheses: ['stablecoin looks early'],
  lessonSignals: ['AI deploys still winning'],
  priorityFocus: ['ai: deploy fast'],
  avoidTags: ['bsc'],
  metaBoard: [],
  narrativeClusters: [],
  triggerPhrases: [],
  operatorConfidence: {
    mode: 'balanced',
    score: 58,
    rationale: 'Signals are mixed but still tradable.',
  },
}

describe('IntelligenceHistory', () => {
  beforeEach(async () => {
    await rm(TEST_FILE, { force: true })
  })

  afterEach(async () => {
    await rm(TEST_FILE, { force: true })
  })

  it('records only one snapshot per day', async () => {
    const history = new IntelligenceHistory(TEST_FILE)
    await history.recordSnapshotIfNeeded(intelligence, new Date('2026-03-29T07:00:00+07:00'))
    await history.recordSnapshotIfNeeded(intelligence, new Date('2026-03-29T08:00:00+07:00'))

    const snapshots = await history.listSnapshots()
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0]?.currentMeta).toEqual(['ai', 'base'])
  })
})

describe('snapshot retention', () => {
  test('pruneOldSnapshots keeps only latest 90 entries', async () => {
    // Create instance — use a temp path that won't conflict
    const hist = new IntelligenceHistory(`data/intel-test-${Date.now()}.json`)
    // Inject 95 snapshots directly
    ;(hist as any).snapshots = Array.from({ length: 95 }, (_, i) => ({
      dayKey: `2024-01-${String(i + 1).padStart(2, '0')}`,
      snapshot: {},
    }))
    await hist.pruneOldSnapshots()
    expect((hist as any).snapshots).toHaveLength(90)
  })
})
