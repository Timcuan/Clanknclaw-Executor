import { z } from 'zod'
import { createLogger } from '../logger.js'
import type { TrendingToken } from '../types.js'
import { socialSignalMemory } from '../social-signals.js'
import { sourceHealth } from '../source-health.js'
import { getRandomUserAgent } from './screening.js'

const log = createLogger('twitter')

const TweetSchema = z.object({
  id: z.string(),
  url: z.string().optional(),
  text: z.string(),
  author: z
    .object({
      id: z.string(),
      userName: z.string().optional(),
      name: z.string().optional(),
    })
    .optional(),
  createdAt: z.string(),
  likeCount: z.number().default(0),
  retweetCount: z.number().default(0),
  replyCount: z.number().default(0),
  quoteCount: z.number().default(0),
  viewCount: z.number().default(0),
})

const TwitterResponseSchema = z.object({
  tweets: z.array(TweetSchema).default([]),
})

export interface Tweet {
  id: string
  url?: string
  text: string
  authorId: string
  authorUsername?: string
  authorName?: string
  createdAt: string
  likes: number
  retweets: number
  replies: number
  quotes: number
  views: number
}

export interface TwitterSearchResult {
  tweets: Tweet[]
  totalEngagement: number
}

// Catch requests to deploy bots — don't require "base" in text; @bankrbot always deploys on Base
const DEPLOY_QUERY =
  '(@bankrbot OR @clankerdeploy) (deploy OR launch OR create) -is:retweet lang:en'
const BANKR_BASE_QUERY =
  '(@bankrbot) (deploy OR launch OR create) -is:retweet lang:en'
const BASE_NATIVE_QUERY =
  '(@bankrbot OR bankr OR zora OR "creator coin" OR "on zora") (base OR "on base") -is:retweet lang:en'
const TWITTER_CACHE_TTL_MS = 15_000
const twitterSearchCache = new Map<string, { expiresAt: number; data: TwitterSearchResult }>()
let twitterBlockedUntil = 0

function getTwitterBackoffMs(status: number): number {
  if (status === 402) return 6 * 60 * 60 * 1000
  if (status === 429) return 30 * 60 * 1000
  return 2 * 60 * 1000
}

interface SocialSignalFetchOptions {
  markSeen?: boolean
}

function mapTweet(tweet: z.infer<typeof TweetSchema>): Tweet {
  return {
    id: tweet.id,
    ...(tweet.url !== undefined ? { url: tweet.url } : {}),
    text: tweet.text,
    authorId: tweet.author?.id ?? 'unknown',
    ...(tweet.author?.userName !== undefined ? { authorUsername: tweet.author.userName } : {}),
    ...(tweet.author?.name !== undefined ? { authorName: tweet.author.name } : {}),
    createdAt: tweet.createdAt,
    likes: tweet.likeCount,
    retweets: tweet.retweetCount,
    replies: tweet.replyCount,
    quotes: tweet.quoteCount,
    views: tweet.viewCount,
  }
}

function computeEngagement(tweet: Tweet): number {
  return tweet.likes + tweet.retweets * 3 + tweet.replies + tweet.quotes * 2
}

function extractTokenSymbol(text: string): string | null {
  const symbolPatterns = [
    /\bwith symbol\s+\$?([A-Z0-9]{2,10})\b/i,
    /\bsymbol[:\s]+\$?([A-Z0-9]{2,10})\b/i,
    /\bticker[:\s]+\$?([A-Z0-9]{2,10})\b/i,
    /\$([A-Z][A-Z0-9]{1,9})\b/,
    // @bankrbot deploy/launch SYMBOL (all-caps word after the action verb)
    /(?:@bankrbot|@clankerdeploy)\s+(?:deploy|launch|create)\s+([A-Z][A-Z0-9]{1,9})\b/,
    // "deploy $SYMBOL" or "launch $SYMBOL" anywhere in text
    /(?:deploy|launch|create)\s+\$([A-Z0-9]{2,10})\b/i,
  ]

  for (const pattern of symbolPatterns) {
    const match = text.match(pattern)
    if (match?.[1]) return match[1].toUpperCase()
  }

  return null
}

function extractTokenName(text: string): string | null {
  const namePatterns = [
    /\bcalled\s+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|\s+on base|\s+ticker|$)/i,
    /\bcreator coin(?:\s+on zora)?\s+for\s+base\s+called\s+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|$)/i,
    /\btoken(?:\s+name)?[:\s]+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|\s+on base|\s+ticker|$)/i,
    /\bname[:\s]+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|\s+symbol|\s+ticker|$)/i,
    /\bdeploy\s+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|\s+on base|\s+ticker|$)/i,
    /\blaunch\s+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|\s+on base|\s+ticker|$)/i,
    /\bcreate\s+([A-Za-z0-9][A-Za-z0-9 _-]{1,40}?)(?:\s+with symbol|\s+on base|\s+ticker|$)/i,
  ]

  for (const pattern of namePatterns) {
    const match = text.match(pattern)
    const value = match?.[1]?.trim()
    if (value) return value
  }

  return null
}

function extractSocialThemes(text: string): string[] {
  const lower = text.toLowerCase()
  const tags = new Set<string>()
  if (lower.includes('cto') || lower.includes('community takeover')) tags.add('cto')
  if (lower.includes('fair launch')) tags.add('fair_launch')
  if (lower.includes('stealth launch')) tags.add('stealth_launch')
  if (lower.includes('ca posted') || lower.includes('contract address')) tags.add('ca_posted')
  if (lower.includes('raid') || lower.includes('raiding')) tags.add('raid')
  if (lower.includes('ai')) tags.add('ai')
  if (lower.includes('bankr') || lower.includes('@bankrbot')) tags.add('bankr')
  if (lower.includes('clanker') || lower.includes('@clankerdeploy')) tags.add('clanker')
  if (lower.includes('zora') || lower.includes('creator coin')) tags.add('zora')
  if (lower.includes('base') || lower.includes('on base')) tags.add('base_native')
  return Array.from(tags)
}

function buildSocialDeploySignal(tweet: Tweet): TrendingToken | null {
  const symbol = extractTokenSymbol(tweet.text)
  const name = extractTokenName(tweet.text) ?? symbol
  if (!symbol || !name) return null

  const createdAtMs = Date.parse(tweet.createdAt)
  const minutesOld = Number.isFinite(createdAtMs)
    ? Math.max(1, Math.floor((Date.now() - createdAtMs) / 60_000))
    : 60
  const freshnessBoost = Math.max(1, 60 - Math.min(minutesOld, 55))
  const syntheticMomentum = computeEngagement(tweet) * 40 + freshnessBoost * 120
  const lower = tweet.text.toLowerCase()
  const themeTags = [
    'twitter',
    'deploy',
    ...extractSocialThemes(tweet.text),
    ...(lower.includes('bankr') || lower.includes('@bankrbot') ? ['x_tag_bankr'] : []),
    ...(lower.includes('clanker') || lower.includes('@clankerdeploy') ? ['x_tag_clanker'] : []),
  ]

  return {
    chain: 'base',
    address: tweet.url ?? `tweet:${tweet.id}`,
    symbol,
    name,
    volume1h: syntheticMomentum,
    swaps1h: Math.max(1, Math.round(syntheticMomentum / 250)),
    holderCount: 0,
    marketCap: 0,
    priceChange1h: 0,
    source: 'twitter',
    isExplicitDeploySignal: true,   // someone is actively asking Bankr/Clanker to deploy — frontrun
    signalTimestamp: Number.isFinite(createdAtMs) ? createdAtMs : Date.now(),
    themeTags,
  }
}

function buildBaseSocialSignal(tweet: Tweet): TrendingToken | null {
  const baseSignal = buildSocialDeploySignal(tweet)
  if (baseSignal === null) return null
  return {
    ...baseSignal,
    source: 'base',
    themeTags: Array.from(new Set([...(baseSignal.themeTags ?? []), 'base', 'base_native'])),
  }
}

function buildBankrBaseSignal(tweet: Tweet): TrendingToken | null {
  const baseSignal = buildBaseSocialSignal(tweet)
  if (baseSignal === null) return null
  return {
    ...baseSignal,
    themeTags: Array.from(new Set([...(baseSignal.themeTags ?? []), 'bankr', 'bankrbot', 'base_native'])),
  }
}

export async function searchTweets(query: string, maxResults = 20): Promise<TwitterSearchResult> {
  const cacheKey = `${query}:${maxResults}`
  const cached = twitterSearchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data
  }
  if (twitterBlockedUntil > Date.now()) {
    sourceHealth.markFailure('twitter', 'cooldown active', twitterBlockedUntil)
    return { tweets: [], totalEngagement: 0 }
  }
  const apiKey = process.env['TWITTERAPI_IO_KEY']
  sourceHealth.touch('twitter')
  if (!apiKey) {
    log.warn('TWITTERAPI_IO_KEY not set — skipping Twitter signal')
    sourceHealth.markFailure('twitter', 'missing api key')
    return { tweets: [], totalEngagement: 0 }
  }

  try {
    const params = new URLSearchParams({
      query,
      max_results: String(maxResults),
    })
    const res = await fetch(
      `https://api.twitterapi.io/twitter/tweet/advanced_search?${params}`,
      {
        headers: { 
          'X-API-Key': apiKey,
          'User-Agent': getRandomUserAgent(),
        },
        signal: AbortSignal.timeout(10000),
      },
    )
    if (!res.ok) {
      log.warn({ status: res.status }, 'Twitter search non-ok')
      const nextRetryAt = Date.now() + getTwitterBackoffMs(res.status)
      if (res.status === 402 || res.status === 429) {
        twitterBlockedUntil = nextRetryAt
      }
      sourceHealth.markFailure('twitter', `http ${res.status}`, nextRetryAt)
      return { tweets: [], totalEngagement: 0 }
    }
    const parsed = TwitterResponseSchema.safeParse(await res.json())
    if (!parsed.success) {
      sourceHealth.markFailure('twitter', 'schema parse failed')
      return { tweets: [], totalEngagement: 0 }
    }

    const tweets: Tweet[] = parsed.data.tweets.map(mapTweet)
    const totalEngagement = tweets.reduce((sum, t) => sum + computeEngagement(t), 0)
    twitterBlockedUntil = 0
    sourceHealth.markSuccess('twitter')
    const result = { tweets, totalEngagement }
    twitterSearchCache.set(cacheKey, { expiresAt: Date.now() + TWITTER_CACHE_TTL_MS, data: result })
    return result
  } catch (err) {
    log.warn({ err, query }, 'Twitter search failed')
    sourceHealth.markFailure('twitter', err instanceof Error ? err.message : 'network failure')
    return { tweets: [], totalEngagement: 0 }
  }
}

export async function fetchSocialDeploySignals(maxResults = 20): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(maxResults, { markSeen: true })
}

export async function peekSocialDeploySignals(maxResults = 20): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(maxResults, { markSeen: false })
}

async function fetchSocialDeploySignalsInternal(
  maxResults: number,
  options: SocialSignalFetchOptions,
): Promise<TrendingToken[]> {
  const result = await searchTweets(DEPLOY_QUERY, maxResults)
  const unseenIds = options.markSeen === false
    ? result.tweets.map((tweet) => tweet.id)
    : await socialSignalMemory.filterUnseen(result.tweets.map((tweet) => tweet.id))
  const freshSignals = result.tweets
    .filter((tweet) => unseenIds.includes(tweet.id))
    .map(buildSocialDeploySignal)
    .filter((token): token is TrendingToken => token !== null)
  if (options.markSeen !== false) {
    await socialSignalMemory.markSeen(
      freshSignals.map((signal) => {
        const match = signal.address.match(/status\/([^/?#]+)/)
        return match?.[1] ?? signal.address.replace('tweet:', '')
      }),
    )
  }
  return freshSignals
}

export async function fetchBaseSocialSignals(maxResults = 15): Promise<TrendingToken[]> {
  return fetchBaseSocialSignalsInternal(maxResults, { markSeen: true })
}

export async function peekBaseSocialSignals(maxResults = 15): Promise<TrendingToken[]> {
  return fetchBaseSocialSignalsInternal(maxResults, { markSeen: false })
}

async function fetchBaseSocialSignalsInternal(
  maxResults: number,
  options: SocialSignalFetchOptions,
): Promise<TrendingToken[]> {
  const result = await searchTweets(BASE_NATIVE_QUERY, maxResults)
  const unseenIds = options.markSeen === false
    ? result.tweets.map((tweet) => tweet.id)
    : await socialSignalMemory.filterUnseen(result.tweets.map((tweet) => tweet.id))
  const freshSignals = result.tweets
    .filter((tweet) => unseenIds.includes(tweet.id))
    .map(buildBaseSocialSignal)
    .filter((token): token is TrendingToken => token !== null)
  if (options.markSeen !== false) {
    await socialSignalMemory.markSeen(
      freshSignals.map((signal) => {
        const match = signal.address.match(/status\/([^/?#]+)/)
        return match?.[1] ?? signal.address.replace('tweet:', '')
      }),
    )
  }
  return freshSignals
}

export async function fetchBankrBaseSignals(maxResults = 10): Promise<TrendingToken[]> {
  return fetchBankrBaseSignalsInternal(maxResults, { markSeen: true })
}

export async function peekBankrBaseSignals(maxResults = 10): Promise<TrendingToken[]> {
  return fetchBankrBaseSignalsInternal(maxResults, { markSeen: false })
}

async function fetchBankrBaseSignalsInternal(
  maxResults: number,
  options: SocialSignalFetchOptions,
): Promise<TrendingToken[]> {
  const result = await searchTweets(BANKR_BASE_QUERY, maxResults)
  const unseenIds = options.markSeen === false
    ? result.tweets.map((tweet) => tweet.id)
    : await socialSignalMemory.filterUnseen(result.tweets.map((tweet) => tweet.id))
  const freshSignals = result.tweets
    .filter((tweet) => unseenIds.includes(tweet.id))
    .map(buildBankrBaseSignal)
    .filter((token): token is TrendingToken => token !== null)
  if (options.markSeen !== false) {
    await socialSignalMemory.markSeen(
      freshSignals.map((signal) => {
        const match = signal.address.match(/status\/([^/?#]+)/)
        return match?.[1] ?? signal.address.replace('tweet:', '')
      }),
    )
  }
  return freshSignals
}
