import type { TrendingToken } from '../types.js'
import { sourceHealth } from '../source-health.js'
import { socialSignalMemory } from '../social-signals.js'
import { batchExtractDeploymentParameters, type DeploymentParameters } from '../discovery/shared/social-parser.js'
import { createLogger } from '../logger.js'

const log = createLogger('twitter')

const TWITTER_API_BASE = 'https://api.twitterapi.io/twitter'
const SEARCH_QUERY = '(@clankerdeploy OR @bankrbot) deploy'

export interface TwitterTweet {
  id: string
  text: string
  author: {
    userName: string
    name: string
  }
  createdAt: string
  url: string
  entities?: {
    media?: { media_url_https: string }[]
  }
}

interface TwitterSearchResponse {
  tweets: TwitterTweet[]
}

/**
 * Fetch mentions of @clanker or @bankrbot from X using TwitterAPI.io
 */
async function fetchTwitterSearch(query: string): Promise<TwitterTweet[]> {
  const apiKey = process.env['TWITTERAPI_IO_KEY']
  if (!apiKey) {
    log.warn('TWITTERAPI_IO_KEY not set, skipping Twitter search')
    return []
  }

  sourceHealth.touch('twitter')

  try {
    const url = `${TWITTER_API_BASE}/tweet/advanced_search?query=${encodeURIComponent(query)}&query_type=Latest&count=20`
    const res = await fetch(url, {
      headers: {
        'X-API-Key': apiKey,
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    })

    if (!res.ok) {
      const errorText = await res.text()
      throw new Error(`TwitterAPI.io HTTP ${res.status}: ${errorText}`)
    }

    const data = (await res.json()) as TwitterSearchResponse
    sourceHealth.markSuccess('twitter')
    return data.tweets || []
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    log.error({ err }, 'Twitter search failed')
    sourceHealth.markFailure('twitter', message)
    return []
  }
}

/**
 * Build a TrendingToken candidate from a tweet and its parsed parameters
 */
function buildTwitterSignal(tweet: TwitterTweet, params: DeploymentParameters | null): TrendingToken | null {
  const symbol = params?.symbol
  const name = params?.name ?? symbol
  const isIntentional = params?.isDeploymentIntent ?? false

  if (!symbol || !name || !isIntentional) return null

  // Calculate synthetic momentum based on freshness
  const publishedAt = Date.parse(tweet.createdAt)
  const minutesOld = Math.max(1, Math.floor((Date.now() - publishedAt) / 60_000))
  const freshnessBoost = Math.max(1, 60 - Math.min(minutesOld, 55))
  const syntheticMomentum = 5000 + freshnessBoost * 100

  // Extract themes
  const lowerText = tweet.text.toLowerCase()
  const themeTags = [
    'twitter',
    'deploy',
    ...(lowerText.includes('clanker') ? ['x_tag_clanker'] : []),
    ...(lowerText.includes('bankr') ? ['x_tag_bankr'] : []),
  ]

  // Extract image from entities if LLM didn't find one
  let imageUrl = params?.imageUrl
  if (!imageUrl && tweet.entities?.media?.[0]) {
    imageUrl = tweet.entities.media[0].media_url_https
  }

  return {
    chain: 'base',
    address: tweet.url || `tweet:${tweet.id}`,
    symbol,
    name,
    description: params?.description ?? undefined,
    imageUrl: imageUrl ?? undefined,
    volume1h: syntheticMomentum,
    swaps1h: Math.max(1, Math.round(syntheticMomentum / 200)),
    holderCount: 0,
    marketCap: 0,
    priceChange1h: 0,
    source: 'twitter',
    isExplicitDeploySignal: true,
    signalTimestamp: publishedAt,
    themeTags,
  }
}

/**
 * Main discovery entry point for Twitter (X)
 */
export async function fetchTwitterDeploySignals(options: { markSeen?: boolean } = {}): Promise<TrendingToken[]> {
  const tweets = await fetchTwitterSearch(SEARCH_QUERY)
  if (tweets.length === 0) return []

  const allIds = tweets.map(t => t.id)
  const unseenIds = options.markSeen === false
    ? allIds
    : await socialSignalMemory.filterUnseen(allIds)

  const unseenTweets = tweets.filter(t => unseenIds.includes(t.id))
  if (unseenTweets.length === 0) return []

  // Extract deployment parameters using LLM in batch
  const extractionResults = await batchExtractDeploymentParameters(unseenTweets.map(t => t.text))
  
  const tokens: TrendingToken[] = []
  for (let i = 0; i < unseenTweets.length; i++) {
    const tweet = unseenTweets[i]
    if (!tweet) continue
    const params = extractionResults[i] || null
    const token = buildTwitterSignal(tweet, params)
    if (token) tokens.push(token)
  }

  if (options.markSeen !== false) {
    await socialSignalMemory.markSeen(unseenTweets.map(t => t.id))
  }

  return tokens
}

/**
 * Diagnostic tool to peek at recent mentions without marking them as seen
 */
export async function peekTwitterDeploySignals(): Promise<TrendingToken[]> {
  return fetchTwitterDeploySignals({ markSeen: false })
}
/**
 * Search Twitter/X for a general query
 */
export async function searchTwitter(query: string): Promise<{ text: string, url: string, publishedAt: number }[]> {
  const tweets = await fetchTwitterSearch(query)
  return tweets.map(t => ({
    text: t.text,
    url: t.url,
    publishedAt: Date.parse(t.createdAt),
  }))
}
