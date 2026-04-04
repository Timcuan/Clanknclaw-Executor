import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('adaptive cache TTL', () => {
  it('pumping token uses 15s TTL', async () => {
    const { getCacheTtl } = await import('./screening.js')
    const pumpingToken = { priceChange1h: 30, swaps1h: 60 }
    expect(getCacheTtl(pumpingToken)).toBe(15_000)
  })

  it('normal token uses 30s TTL', async () => {
    const { getCacheTtl } = await import('./screening.js')
    const normalToken = { priceChange1h: 5, swaps1h: 10 }
    expect(getCacheTtl(normalToken)).toBe(30_000)
  })
})

describe('6h interval fetch', () => {
  it('tokens in both 1h and 6h get multiInterval flag', async () => {
    const { mergeMultiIntervalCandidates } = await import('./screening.js')
    const token1h = { chain: 'solana', address: '0xaaa', symbol: 'X', volume1h: 6000, swaps1h: 20, holderCount: 60, marketCap: 50000, priceChange1h: 5, name: 'X', source: 'gmgn' } as const
    const token6h = { ...token1h }
    const merged = mergeMultiIntervalCandidates([token1h], [token6h])
    expect(merged[0]!.multiInterval).toBe(true)
  })

  it('6h-only tokens are excluded from merged result', async () => {
    const { mergeMultiIntervalCandidates } = await import('./screening.js')
    const token1h = { chain: 'solana', address: '0xaaa', symbol: 'A', volume1h: 6000, swaps1h: 20, holderCount: 60, marketCap: 50000, priceChange1h: 5, name: 'A', source: 'gmgn' } as const
    const token6hOnly = { chain: 'solana', address: '0xbbb', symbol: 'B', volume1h: 3000, swaps1h: 10, holderCount: 30, marketCap: 20000, priceChange1h: 1, name: 'B', source: 'gmgn' } as const
    const merged = mergeMultiIntervalCandidates([token1h], [token6hOnly])
    expect(merged).toHaveLength(1)
    expect(merged[0]!.address).toBe('0xaaa')
    expect(merged[0]!.multiInterval).toBeUndefined()
  })
})

const mockGmgnResponse = {
  code: 0,
  msg: 'success',
  data: {
    rank: [
      {
        chain: 'sol',
        address: 'SolanaTokenAddress111',
        symbol: 'HYPE',
        swaps: 5000,
        volume: 500000,
        market_cap: 2000000,
        holder_count: 500,
        price: 0.001,
        is_honeypot: 0,
        renounced: 1,
      },
    ],
  },
}

describe('GMGN per-chain cooldown', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('solana cooldown does not block BSC', async () => {
    const { setGmgnCooldown, isGmgnBlocked } = await import('./screening.js')
    setGmgnCooldown('solana', Date.now() + 60 * 60 * 1000)
    expect(isGmgnBlocked('solana')).toBe(true)
    expect(isGmgnBlocked('bsc')).toBe(false)
  })

  it('cooldown expires correctly', async () => {
    const { setGmgnCooldown, isGmgnBlocked } = await import('./screening.js')
    setGmgnCooldown('solana', Date.now() - 1000)
    expect(isGmgnBlocked('solana')).toBe(false)
  })
})

describe('fetchGmgnTrending', () => {
  let fetchSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.resetModules()
    fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockGmgnResponse,
    })
    vi.stubGlobal('fetch', fetchSpy)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('returns parsed TrendingToken array', async () => {
    const { fetchGmgnTrending } = await import('./screening.js')
    const tokens = await fetchGmgnTrending('sol', '1h')
    expect(tokens).toHaveLength(1)
    expect(tokens[0]?.symbol).toBe('HYPE')
    expect(tokens[0]?.volume1h).toBe(500000)
    expect(tokens[0]?.source).toBe('gmgn')
    expect(tokens[0]?.chain).toBe('solana')
  })

  it('sends Cloudflare bypass headers', async () => {
    const { fetchGmgnTrending } = await import('./screening.js')
    await fetchGmgnTrending('sol', '1h')
    const [, options] = fetchSpy.mock.calls[0] as [string, RequestInit]
    const headers = options.headers as Record<string, string>
    expect(headers['User-Agent']).toBeTruthy()
    expect(headers.Referer).toBe('https://gmgn.ai/')
  })

  it('passes GMGN_API_KEY as x-api-key and x-route-key headers', async () => {
    process.env['GMGN_API_KEY'] = 'test-api-key'
    const { fetchGmgnTrending } = await import('./screening.js')
    try {
      await fetchGmgnTrending('sol', '1h')
      const call = vi.mocked(global.fetch).mock.calls[0]
      if (!call) throw new Error('fetch not called')
      const [, opts] = call
      const headers = (opts?.headers as Record<string, string>) || {}
      expect(headers['x-api-key']).toBe('test-api-key')
      expect(headers['x-route-key']).toBe('test-api-key')
    } finally {
      delete process.env['GMGN_API_KEY']
    }
  })

  it('returns [] on non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }))
    const { fetchGmgnTrending } = await import('./screening.js')
    expect(await fetchGmgnTrending('sol', '1h')).toEqual([])
  })

  it('filters by minHolderCount', async () => {
    const { fetchGmgnTrending } = await import('./screening.js')
    const tokens = await fetchGmgnTrending('sol', '1h', { minHolderCount: 1000 })
    expect(tokens).toEqual([]) // holder_count: 500 < 1000
  })

  it('backs off after 403 to avoid repeated GMGN calls', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: false, status: 403 })
    vi.stubGlobal('fetch', fetchSpy)
    const { fetchGmgnTrending } = await import('./screening.js')
    expect(await fetchGmgnTrending('sol', '1h')).toEqual([])
    expect(await fetchGmgnTrending('sol', '1h')).toEqual([])
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('uses GMGN_BASE_URL as endpoint alias when GMGN_API_ENDPOINT is unset', async () => {
    process.env['GMGN_BASE_URL'] = 'https://gmgn-proxy.internal'
    const { fetchGmgnTrending } = await import('./screening.js')
    try {
      await fetchGmgnTrending('sol', '1h')
      const [url] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(url.startsWith('https://gmgn-proxy.internal/defi/quotation/v1/rank/sol/swaps/1h')).toBe(true)
    } finally {
      delete process.env['GMGN_BASE_URL']
    }
  })

  it('retries once on network error before falling back', async () => {
    let callCount = 0
    const mockFetch = vi.fn().mockImplementation(() => {
      callCount++
      if (callCount === 1) return Promise.reject(new Error('network error'))
      return Promise.resolve({ ok: true, json: async () => mockGmgnResponse })
    })
    vi.stubGlobal('fetch', mockFetch)
    const { fetchGmgnTrending } = await import('./screening.js')
    await fetchGmgnTrending('sol', '1h')
    expect(callCount).toBe(2) // one failure + one retry
  })

  it('falls back to CodeTabs when direct GMGN request throws on VPS-like network failures', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new Error('connect timeout')) // attempt 1
      .mockRejectedValueOnce(new Error('connect timeout')) // retry attempt 2
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify(mockGmgnResponse),
      })) // CodeTabs fallback

    const { fetchGmgnTrending } = await import('./screening.js')
    const tokens = await fetchGmgnTrending('sol', '1h')

    expect(tokens).toHaveLength(1)
    expect(tokens[0]?.symbol).toBe('HYPE')
    expect(vi.mocked(global.fetch)).toHaveBeenCalledTimes(3)
    const [fallbackUrl] = vi.mocked(global.fetch).mock.calls[2] as [string, RequestInit]
    expect(fallbackUrl).toContain('api.codetabs.com/v1/proxy')
  })

  it('treats CodeTabs HTML challenge pages as invalid and degrades cleanly', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => '<!DOCTYPE html><html><body>cloudflare challenge</body></html>',
      }))

    const { fetchGmgnTrending } = await import('./screening.js')
    const tokens = await fetchGmgnTrending('sol', '1h')

    expect(tokens).toEqual([])
    expect(vi.mocked(global.fetch)).toHaveBeenCalledTimes(2)
  })

  it('degrades cleanly when both direct GMGN and free proxy fail on VPS', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new Error('connect timeout'))
      .mockResolvedValueOnce({
        ok: true,
        text: async () => '<!DOCTYPE html><html><body>challenge</body></html>',
      }))

    const { fetchGmgnTrending } = await import('./screening.js')
    await expect(fetchGmgnTrending('sol', '1h')).resolves.toEqual([])
  })
})

describe('fetchGmgnTokenData', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('falls back to CodeTabs for token lookup when direct GMGN request gets blocked', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({
          code: 0,
          data: {
            token: {
              address: '0xabc',
              symbol: 'GMGN',
              name: 'GMGN Token',
              logo: 'https://img.test/token.png',
              volume_1h: '1200',
              swaps_1h: '7',
              holder_count: '42',
              market_cap: '55555',
              price_change_1h: '5.1',
            },
          },
        }),
      }))

    const { fetchGmgnTokenData } = await import('./screening.js')
    const token = await fetchGmgnTokenData('bsc', '0xabc')

    expect(token).toEqual(expect.objectContaining({
      address: '0xabc',
      symbol: 'GMGN',
      chain: 'bsc',
      source: 'gmgn',
    }))
    expect(vi.mocked(global.fetch)).toHaveBeenCalledTimes(2)
  })
})

describe('fetchGeckoTerminalTrending', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns mapped trending tokens from GeckoTerminal new pools', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            attributes: {
              address: 'pool-1',
              name: 'Bird Token / WSOL',
              market_cap_usd: '125000',
              fdv_usd: '125000',
              volume_usd: { h1: '10000' },
              transactions: { h1: { buys: 12, sells: 8 } },
            },
            relationships: {
              base_token: {
                data: {
                  id: 'token-1',
                },
              },
            },
          },
        ],
        included: [
          {
            id: 'token-1',
            type: 'token',
            attributes: {
              address: 'bird-1',
              name: 'Bird Token',
              symbol: 'BIRD',
            },
          },
        ],
      }),
    }))
    const { fetchGeckoTerminalTrending } = await import('./screening.js')
    const tokens = await fetchGeckoTerminalTrending('solana')
    expect(tokens).toEqual([
      expect.objectContaining({
        symbol: 'BIRD',
        volume1h: 10000,
        swaps1h: 20,
        marketCap: 125000,
        source: 'geckoterminal',
        chain: 'solana',
      }),
    ])
  })

  it('uses a short cache TTL to avoid repeated upstream calls in the same cycle window', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            attributes: {
              address: 'pool-1',
              name: 'Bird Token / WSOL',
              market_cap_usd: '125000',
              fdv_usd: '125000',
              volume_usd: { h1: '10000' },
              transactions: { h1: { buys: 12, sells: 8 } },
            },
            relationships: {
              base_token: {
                data: {
                  id: 'token-1',
                },
              },
            },
          },
        ],
        included: [
          {
            id: 'token-1',
            type: 'token',
            attributes: {
              address: 'bird-1',
              name: 'Bird Token',
              symbol: 'BIRD',
            },
          },
        ],
      }),
    })
    vi.stubGlobal('fetch', fetchSpy)
    const { fetchGeckoTerminalTrending } = await import('./screening.js')
    await fetchGeckoTerminalTrending('solana')
    await fetchGeckoTerminalTrending('solana')
    // First call fetches both new_pools + trending_pools in parallel (2 requests),
    // second call is served from cache — total 2 fetch calls
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })
})

describe('fetchZoraBaseActivity', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env['ZORA_API_KEY']
  })

  it('maps Zora explore results into Base-native trending tokens', async () => {
    process.env['ZORA_API_KEY'] = 'zora-test'
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          exploreList: {
            edges: [
              {
                node: {
                  name: 'Zora New',
                  description: 'Creator coin on Base',
                  address: '0xzora1',
                  symbol: 'ZNEW',
                  totalVolume: '100000',
                  volume24h: '24000',
                  marketCap: '250000',
                  createdAt: new Date().toISOString(),
                  chainId: 8453,
                  coinType: 'CREATOR',
                },
              },
            ],
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          exploreList: {
            edges: [],
          },
        }),
      }))
    const { fetchZoraBaseActivity } = await import('./screening.js')
    const tokens = await fetchZoraBaseActivity()
    expect(tokens).toEqual([
      expect.objectContaining({
        symbol: 'ZNEW',
        chain: 'base',
        source: 'base',
        themeTags: expect.arrayContaining(['zora', 'base_native']),
        signalTimestamp: expect.any(Number),
      }),
    ])
  })
})
