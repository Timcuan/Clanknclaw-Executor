import { describe, expect, it, vi } from 'vitest'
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

    const wrapped = createSingleFlight('test', fn)
    const first = wrapped()
    const second = wrapped()

    expect(await second).toBe('test already running')
    resolveRun?.()
    expect(await first).toBe('done')
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
