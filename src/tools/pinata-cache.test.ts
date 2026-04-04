import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PinataCache } from './pinata-cache.js'

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn().mockResolvedValue(undefined),
}))

describe('PinataCache', () => {
  let cache: PinataCache

  beforeEach(() => {
    cache = new PinataCache()
    vi.clearAllMocks()
  })

  it('sets and gets a value', async () => {
    await cache.set('url1', 'hash1')
    expect(cache.get('url1')).toBe('hash1')
  })

  it('returns null for missing value', () => {
    expect(cache.get('missing')).toBe(null)
  })

  it('expires values after TTL', async () => {
    await cache.set('url1', 'hash1', 1) // 1ms TTL
    await new Promise((r) => setTimeout(r, 2))
    expect(cache.get('url1')).toBe(null)
  })

  it('handles corrupted cache file gracefully', async () => {
    const { readFile } = await import('node:fs/promises')
    vi.mocked(readFile).mockRejectedValueOnce(new Error('no file'))
    await cache.init()
    expect(cache.get('any')).toBe(null)
  })
})
