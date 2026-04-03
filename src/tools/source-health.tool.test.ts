import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGetSourceHealth } = vi.hoisted(() => ({
  mockGetSourceHealth: vi.fn(),
}))

vi.mock('../source-health.js', () => ({
  getSourceHealth: mockGetSourceHealth,
}))

describe('get_source_health tool', () => {
  beforeEach(() => {
    mockGetSourceHealth.mockReset()
    mockGetSourceHealth.mockReturnValue({
      gmgn: { source: 'gmgn', status: 'cooldown', lastError: '403', consecutiveFailures: 2, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: 2 },
      dexscreener: { source: 'dexscreener', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
      geckoterminal: { source: 'geckoterminal', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
      twitter: { source: 'twitter', status: 'degraded', lastError: 'missing api key', consecutiveFailures: 1, lastAttemptAt: 1, lastSuccessAt: null, nextRetryAt: null },
      base: { source: 'base', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
      zora: { source: 'zora', status: 'healthy', lastError: null, consecutiveFailures: 0, lastAttemptAt: 1, lastSuccessAt: 1, nextRetryAt: null },
    })
  })

  it('returns current source health snapshot', async () => {
    const { executeTool } = await import('./executor.js')
    const result = await executeTool('get_source_health', {})

    expect(result).toEqual(
      expect.objectContaining({
        gmgn: expect.objectContaining({ status: 'cooldown' }),
        dexscreener: expect.objectContaining({ status: 'healthy' }),
      }),
    )
  })
})
