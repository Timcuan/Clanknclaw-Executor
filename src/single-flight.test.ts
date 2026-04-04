import { describe, expect, it, test, vi } from 'vitest'
import { createSingleFlight } from './single-flight.js'

describe('createSingleFlight', () => {
  it('skips overlapping executions while one run is in progress', async () => {
    let resolveRun: (() => void) | undefined
    const fn = vi.fn().mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveRun = () => resolve('done')
        }),
    )

    const sf = createSingleFlight<string>()
    const first = sf(fn)
    const second = sf(fn)

    await expect(second).rejects.toThrow(/already in progress/i)
    resolveRun?.()
    expect(await first).toBe('done')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('times out if fn hangs', async () => {
    const sf = createSingleFlight<string>({ timeoutMs: 100 })
    const fn = () => new Promise<string>(() => {}) // never resolves
    await expect(sf(fn)).rejects.toThrow(/timeout/i)
  })

  test('resets inFlight after timeout so next call is accepted', async () => {
    const sf = createSingleFlight<string>({ timeoutMs: 50 })
    const fn = () => new Promise<string>(() => {})
    await expect(sf(fn)).rejects.toThrow()
    // After timeout, should accept a new call
    const result = await sf(() => Promise.resolve('ok'))
    expect(result).toBe('ok')
  })
})
