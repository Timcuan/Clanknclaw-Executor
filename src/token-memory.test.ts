import { describe, it, expect, afterEach } from 'vitest'
import { rm } from 'node:fs/promises'
import { TokenMemory } from './token-memory.js'
import type { TokenSnapshot } from './types.js'

const TEST_FILE = 'data/test-token-memory.json'

const snap: TokenSnapshot = {
  timestamp: 1000000,
  volume24h: 5000,
  txns24h: 120,
  liquidity: 10000,
  feesClaimedETH: 0.001,
}

describe('TokenMemory', () => {
  afterEach(async () => {
    await rm(TEST_FILE, { force: true })
  })

  it('addSnapshot and getHistory round-trip', async () => {
    const mem = new TokenMemory(TEST_FILE)
    await mem.addSnapshot('0xtoken', snap)
    const history = await mem.getHistory('0xtoken')
    expect(history).toHaveLength(1)
    expect(history[0]?.volume24h).toBe(5000)
  })

  it('getHistory returns [] for unknown token', async () => {
    const mem = new TokenMemory(TEST_FILE)
    expect(await mem.getHistory('0xunknown')).toEqual([])
  })

  it('getPastDeploys returns all known addresses', async () => {
    const mem = new TokenMemory(TEST_FILE)
    await mem.addSnapshot('0xtokenA', snap)
    await mem.addSnapshot('0xtokenB', snap)
    const deploys = await mem.getPastDeploys()
    expect(deploys).toContain('0xtokena')
    expect(deploys).toContain('0xtokenb')
  })
})
