import { beforeEach, describe, expect, it } from 'vitest'
import { rm } from 'node:fs/promises'
import { OperatorDecisionStore } from './operator-decisions.js'

describe('operator decision store', () => {
  const file = 'data/test-operator-decisions.json'

  beforeEach(async () => {
    await rm(file, { force: true })
  })

  it('records and returns recent operator decisions', async () => {
    const store = new OperatorDecisionStore(file)

    await store.record({
      decision: 'approve',
      focusKey: 'crosschain:0',
      lane: 'crosschain',
      symbol: 'SOLA',
      address: 'So11111111111111111111111111111111111111111',
      chain: 'solana',
      summary: 'approved SOLA for review',
    })
    await store.record({
      decision: 'reject',
      focusKey: 'copycat:0',
      lane: 'copycat',
      symbol: 'COPY',
      address: 'So22222222222222222222222222222222222222222',
      chain: 'solana',
      summary: 'rejected COPY',
    })

    const recent = await store.getRecent(2)

    expect(recent).toHaveLength(2)
    expect(recent[0]).toEqual(expect.objectContaining({
      decision: 'reject',
      symbol: 'COPY',
    }))
    expect(recent[1]).toEqual(expect.objectContaining({
      decision: 'approve',
      symbol: 'SOLA',
    }))
  })
})
