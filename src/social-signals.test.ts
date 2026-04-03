import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rm } from 'node:fs/promises'
import { SocialSignalMemory } from './social-signals.js'

const TEST_FILE = 'data/test-social-signals.json'

describe('SocialSignalMemory', () => {
  let memory: SocialSignalMemory

  beforeEach(() => {
    vi.useRealTimers()
    memory = new SocialSignalMemory(TEST_FILE, 60_000)
  })

  afterEach(async () => {
    await rm(TEST_FILE, { force: true })
  })

  it('filters out tweet ids that were already seen', async () => {
    await memory.markSeen(['1'])
    await expect(memory.filterUnseen(['1', '2'])).resolves.toEqual(['2'])
  })

  it('prunes old tweet ids based on ttl', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-29T00:00:00.000Z'))
    await memory.markSeen(['1'])
    vi.setSystemTime(new Date('2026-03-29T00:02:00.000Z'))
    await expect(memory.filterUnseen(['1'])).resolves.toEqual(['1'])
  })
})
