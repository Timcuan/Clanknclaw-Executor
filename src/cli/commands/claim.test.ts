import { describe, it, expect, vi, beforeEach } from 'vitest'

describe('claimCli parallel', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('runs at most 3 concurrent claims', async () => {
    let inFlight = 0
    let maxConcurrent = 0

    const mockClaim = vi.fn().mockImplementation(async () => {
      inFlight++
      maxConcurrent = Math.max(maxConcurrent, inFlight)
      await new Promise((r) => setTimeout(r, 20))
      inFlight--
      return '0xabc'
    })

    vi.doMock('../../tools/deployer.js', () => ({ claimTokenRewards: mockClaim }))
    vi.doMock('../../state.js', () => ({
      state: {
        getToken: vi.fn(),
        listTokens: vi.fn().mockResolvedValue(
          Array.from({ length: 6 }, (_, i) => ({ address: `0x${i}`, symbol: `TK${i}` }))
        ),
      },
    }))

    const { claimCli } = await import('./claim.js')
    await claimCli({ all: true })

    expect(mockClaim).toHaveBeenCalledTimes(6)
    // currently it is sequential, so maxConcurrent will be 1
    // after parallelization, it should be 3
    expect(maxConcurrent).toBe(3)
  })
})
