import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { rm } from 'node:fs/promises'

const mockResponse = {
  tweets: [
    {
      id: '123',
      url: 'https://x.com/user/status/123',
      text: '$HYPE is going crazy on Solana! 🚀',
      author: { id: 'influencer_1', userName: 'influencer_1', name: 'Influencer' },
      createdAt: '2026-03-28T10:00:00Z',
      likeCount: 500,
      retweetCount: 200,
      replyCount: 50,
      quoteCount: 25,
      viewCount: 10000,
    },
  ],
  has_next_page: false,
}

describe('searchTweets', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => mockResponse }))
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env['TWITTERAPI_IO_KEY']
    return rm('data/social-signals.json', { force: true })
  })

  it('returns parsed tweets with engagement score', async () => {
    const { searchTweets } = await import('./twitter.js')
    const result = await searchTweets('HYPE solana')
    expect(result.tweets).toHaveLength(1)
    expect(result.totalEngagement).toBeGreaterThan(0)
    expect(result.tweets[0]?.text).toContain('HYPE')
  })

  it('returns empty when API key not set', async () => {
    delete process.env['TWITTERAPI_IO_KEY']
    const { searchTweets } = await import('./twitter.js')
    const result = await searchTweets('HYPE')
    expect(result.tweets).toEqual([])
    expect(result.totalEngagement).toBe(0)
  })

  it('enters cooldown after 429 and avoids repeated upstream calls', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
    })
    vi.stubGlobal('fetch', fetchMock)

    const { searchTweets } = await import('./twitter.js')
    const first = await searchTweets('HYPE')
    const second = await searchTweets('HYPE')

    expect(first).toEqual({ tweets: [], totalEngagement: 0 })
    expect(second).toEqual({ tweets: [], totalEngagement: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('enters longer cooldown after 402 and avoids repeated upstream calls', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 402,
    })
    vi.stubGlobal('fetch', fetchMock)

    const { searchTweets } = await import('./twitter.js')
    await searchTweets('BNKR')
    await searchTweets('BNKR')

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('extracts social deploy signals from explicit bot deploy tweets', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: '456',
            url: 'https://x.com/user/status/456',
            text: '@bankrbot deploy TradingBot with symbol MYBOT on base',
            author: { id: 'user-1', userName: 'founder', name: 'Founder' },
            createdAt: new Date().toISOString(),
            likeCount: 42,
            retweetCount: 11,
            replyCount: 5,
            quoteCount: 2,
            viewCount: 1200,
          },
        ],
        has_next_page: false,
      }),
    }))
    const { fetchSocialDeploySignals } = await import('./twitter.js')
    const result = await fetchSocialDeploySignals()
    expect(result).toHaveLength(1)
    expect(result[0]?.symbol).toBe('MYBOT')
    expect(result[0]?.name).toBe('TradingBot')
    expect(result[0]?.chain).toBe('base')
    expect(result[0]?.source).toBe('twitter')
  })

  it('detects CTO and fair-launch style deploy patterns', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: '789',
            url: 'https://x.com/user/status/789',
            text: '@clankerdeploy community takeover for Cat CTO on Base. CA posted. fair launch with symbol CCTO',
            author: { id: 'user-2', userName: 'raider', name: 'Raider' },
            createdAt: new Date().toISOString(),
            likeCount: 18,
            retweetCount: 7,
            replyCount: 4,
            quoteCount: 1,
            viewCount: 900,
          },
        ],
      }),
    }))
    const { fetchSocialDeploySignals } = await import('./twitter.js')
    const result = await fetchSocialDeploySignals()
    expect(result[0]).toEqual(
      expect.objectContaining({
        symbol: 'CCTO',
        source: 'twitter',
        themeTags: expect.arrayContaining(['cto', 'clanker', 'x_tag_clanker']),
      }),
    )
  })

  it('does not return the same social deploy tweet twice', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: 'dupe-1',
            url: 'https://x.com/user/status/dupe-1',
            text: '@bankrbot deploy token called Repeat with symbol RPT on base',
            author: { id: 'user-1', userName: 'founder', name: 'Founder' },
            createdAt: new Date().toISOString(),
            likeCount: 12,
            retweetCount: 4,
            replyCount: 1,
            quoteCount: 0,
            viewCount: 200,
          },
        ],
        has_next_page: false,
      }),
    }))
    const { fetchSocialDeploySignals } = await import('./twitter.js')
    const first = await fetchSocialDeploySignals()
    const second = await fetchSocialDeploySignals()
    expect(first).toHaveLength(1)
    expect(second).toEqual([])
  })

  it('can preview social deploy tweets without consuming them', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: 'peek-1',
            url: 'https://x.com/user/status/peek-1',
            text: '@bankrbot deploy token called Preview with symbol PRVW on base',
            author: { id: 'user-1', userName: 'founder', name: 'Founder' },
            createdAt: new Date().toISOString(),
            likeCount: 12,
            retweetCount: 4,
            replyCount: 1,
            quoteCount: 0,
            viewCount: 200,
          },
        ],
      }),
    }))
    const { peekSocialDeploySignals, fetchSocialDeploySignals } = await import('./twitter.js')
    const preview = await peekSocialDeploySignals()
    const live = await fetchSocialDeploySignals()
    expect(preview).toHaveLength(1)
    expect(live).toHaveLength(1)
  })

  it('extracts base-native opportunity signals for Bankr and Zora posts', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: 'base-1',
            url: 'https://x.com/user/status/base-1',
            text: 'Launching on Zora creator coin with symbol ZBASE on Base. community takeover vibes.',
            author: { id: 'user-zora', userName: 'artist', name: 'Artist' },
            createdAt: new Date().toISOString(),
            likeCount: 21,
            retweetCount: 8,
            replyCount: 5,
            quoteCount: 1,
            viewCount: 1500,
          },
        ],
      }),
    }))
    const { fetchBaseSocialSignals } = await import('./twitter.js')
    const result = await fetchBaseSocialSignals()
    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'ZBASE',
        chain: 'base',
        source: 'base',
        signalTimestamp: expect.any(Number),
        themeTags: expect.arrayContaining(['zora', 'base_native']),
      }),
    ])
  })

  it('parses bankr deploy shorthand and zora creator coin wording', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: 'bankr-1',
            url: 'https://x.com/user/status/bankr-1',
            text: '@bankrbot deploy token called Base Hunter with symbol BHUNT on Base',
            author: { id: 'user-bankr', userName: 'hunter', name: 'Hunter' },
            createdAt: new Date().toISOString(),
            likeCount: 10,
            retweetCount: 3,
            replyCount: 2,
            quoteCount: 0,
            viewCount: 500,
          },
          {
            id: 'zora-1',
            url: 'https://x.com/user/status/zora-1',
            text: 'Creator coin on Zora for Base called Mint Signal with symbol MINTX',
            author: { id: 'user-zora', userName: 'minter', name: 'Minter' },
            createdAt: new Date().toISOString(),
            likeCount: 12,
            retweetCount: 4,
            replyCount: 3,
            quoteCount: 1,
            viewCount: 600,
          },
        ],
      }),
    }))
    const { fetchBaseSocialSignals } = await import('./twitter.js')
    const result = await fetchBaseSocialSignals()
    expect(result.map((token) => token.symbol)).toEqual(['BHUNT', 'MINTX'])
    expect(result[0]?.themeTags).toEqual(expect.arrayContaining(['bankr']))
    expect(result[1]?.themeTags).toEqual(expect.arrayContaining(['zora']))
  })

  it('has a dedicated Bankr Base signal lane', async () => {
    vi.resetModules()
    process.env['TWITTERAPI_IO_KEY'] = 'test-key'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tweets: [
          {
            id: 'bankr-lane-1',
            url: 'https://x.com/user/status/bankr-lane-1',
            text: '@bankrbot deploy token called Clank Fast with symbol CLNKF on base',
            author: { id: 'user-bankr', userName: 'bankrmaxi', name: 'Bankr Maxi' },
            createdAt: new Date().toISOString(),
            likeCount: 9,
            retweetCount: 3,
            replyCount: 1,
            quoteCount: 0,
            viewCount: 400,
          },
        ],
      }),
    }))
    const { fetchBankrBaseSignals } = await import('./twitter.js')
    const result = await fetchBankrBaseSignals()
    expect(result).toEqual([
      expect.objectContaining({
        symbol: 'CLNKF',
        source: 'base',
        themeTags: expect.arrayContaining(['bankr', 'bankrbot', 'base_native']),
      }),
    ])
  })
})
