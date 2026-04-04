import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fetchSocialDeploySignals } from './nitter.js'

vi.mock('../social-signals.js', () => ({
  socialSignalMemory: {
    filterUnseen: vi.fn((ids) => Promise.resolve(ids)),
    markSeen: vi.fn(() => Promise.resolve()),
  },
}))

vi.mock('../source-health.js', () => ({
  sourceHealth: {
    touch: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
    markFailureWithError: vi.fn(),
  },
}))

vi.mock('../discovery/shared/social-parser.js', () => ({
  batchExtractDeploymentParameters: vi.fn((texts: string[]) => Promise.resolve(texts.map(text => {
    if (text.includes('Just talking')) return { symbol: null, name: null, isDeploymentIntent: false, confidence: 0 }
    
    let symbol = 'TEST'
    if (text.includes('PEPE')) symbol = 'PEPE'
    if (text.includes('DOGE')) symbol = 'DOGE'
    const symbolMatch = text.match(/\$([A-Z0-9]+)/i)
    if (symbolMatch) symbol = symbolMatch[1]!.toUpperCase()
    
    return { symbol, name: 'Test Token', isDeploymentIntent: true, confidence: 0.9 }
  }))),
}))

describe('nitter tool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('parses RSS XML and converts to TrendingTokens', async () => {
    const mockRss = `
      <rss>
        <channel>
          <item>
            <title>@clanker deploy $TEST on base</title>
            <link>https://nitter.net/status/1</link>
            <guid>1</guid>
            <pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate>
          </item>
          <item>
            <title>@bankrbot launch PEPE symbol</title>
            <link>https://nitter.net/status/2</link>
            <guid>2</guid>
            <pubDate>Mon, 01 Jan 2024 00:00:01 GMT</pubDate>
          </item>
        </channel>
      </rss>
    `

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => mockRss
    })

    // @ts-ignore - mocking fetch
    global.fetch = mockFetch

    const signals = await fetchSocialDeploySignals()
    
    expect(signals).toBeDefined()
    expect(signals.length).toBeGreaterThanOrEqual(2)
    expect(signals[0]?.symbol).toBe('TEST')
    expect(signals[1]?.symbol).toBe('PEPE')
    expect(signals[0]?.source).toBe('twitter')
    expect(signals[0]?.themeTags).toContain('nitter')
  })

  it('filters items without valid symbols', async () => {
    const mockRss = `
      <rss>
        <channel>
          <item>
            <title>Just talking about @clanker</title>
            <link>https://nitter.net/status/3</link>
            <guid>3</guid>
          </item>
        </channel>
      </rss>
    `

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => mockRss
    })

    // @ts-ignore - mocking fetch
    global.fetch = mockFetch

    const signals = await fetchSocialDeploySignals()
    expect(signals).toHaveLength(0)
  })
})
