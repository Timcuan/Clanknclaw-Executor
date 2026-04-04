import { describe, it, expect, vi, beforeEach } from 'vitest'

describe('runCli timeout guard', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('exits with error when agent exceeds timeout', async () => {
    const mockExit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`)
    })

    // Mock agent to hang forever
    vi.doMock('../../agents/screener.js', () => ({
      runScreenerCycle: vi.fn().mockImplementation(() => new Promise(() => {})),
    }))

    const { runCli } = await import('./run.js')
    
    // We expect it to throw due to our mockExit throwing on process.exit(1)
    // We use a very Short timeout for the test
    await expect(runCli('screener', { timeoutMinutes: 0.0001 })).rejects.toThrow('process.exit(1)')

    mockExit.mockRestore()
  })
})
