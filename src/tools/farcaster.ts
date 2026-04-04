import { z } from 'zod'
import { createLogger } from '../logger.js'
import type { TrendingToken } from '../types.js'
import { sourceHealth } from '../source-health.js'
import { getRandomUserAgent } from './screening.js'
import { batchExtractDeploymentParameters, type DeploymentParameters } from '../discovery/shared/social-parser.js'

const log = createLogger('farcaster')

const CastSchema = z.object({
  hash: z.string(),
  text: z.string(),
  author: z.object({
    fid: z.number(),
    username: z.string().optional(),
    displayName: z.string().optional(),
  }),
  timestamp: z.number(),
  replies: z.object({ count: z.number() }).optional(),
  reactions: z.object({ count: z.number() }).optional(),
  recasts: z.object({ count: z.number() }).optional(),
  watches: z.object({ count: z.number() }).optional(),
})

const WarpcastResponseSchema = z.object({
  result: z.object({
    casts: z.array(CastSchema),
  }),
})

export interface FarcasterCast {
  hash: string
  text: string
  authorFid: number
  authorUsername: string | undefined
  timestamp: number
}

// Search for mentions of the deployment bots
const CLANKER_QUERY = '@clanker deploy'
const BANKR_QUERY = '@bankr deploy'

async function fetchWarpcastSearch(query: string): Promise<FarcasterCast[]> {
  sourceHealth.touch('farcaster')
  try {
    const params = new URLSearchParams({
      q: query,
      limit: '10',
    })
    
    // Warpcast public client API (no auth required for basic search)
    const res = await fetch(`https://client.warpcast.com/v2/search-casts?${params}`, {
      headers: {
        'User-Agent': getRandomUserAgent(),
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    })

    if (!res.ok) {
      sourceHealth.markFailure('farcaster', `Warpcast HTTP ${res.status}`)
      return []
    }

    const raw = await res.json()
    const parsed = WarpcastResponseSchema.safeParse(raw)
    
    if (!parsed.success) {
      log.error({ errors: parsed.error.format() }, 'Warpcast schema mismatch')
      sourceHealth.markFailure('farcaster', 'schema mismatch')
      return []
    }

    sourceHealth.markSuccess('farcaster')
    const casts = parsed.data.result.casts || []
    return casts.map(cast => ({
      hash: cast.hash,
      text: cast.text,
      authorFid: cast.author.fid,
      authorUsername: cast.author.username,
      timestamp: cast.timestamp,
    }))
  } catch (err) {
    sourceHealth.markFailure('farcaster', err instanceof Error ? err.message : 'fetch failed')
    return []
  }
}

function castToTrendingToken(cast: FarcasterCast, params: DeploymentParameters | null): TrendingToken | null {
  const symbol = params?.symbol
  const name = params?.name ?? symbol
  const isIntentional = params?.isDeploymentIntent ?? false

  if (!symbol || !name || !isIntentional) return null

  // Farcaster signals are high-intent for Clanker/Bankr
  const syntheticMomentum = 5000 
  
  const lower = cast.text.toLowerCase()
  const themeTags = ['farcaster', 'deploy', 'mentions']
  let xSignalSource: 'clanker' | 'bankr' | undefined = undefined

  if (lower.includes('clanker') || lower.includes('@clanker')) {
    themeTags.push('clanker', 'x_tag_clanker')
    xSignalSource = 'clanker'
  }
  if (lower.includes('bankr') || lower.includes('@bankr')) {
    themeTags.push('bankr', 'bankrbot', 'x_tag_bankr')
    xSignalSource = 'bankr'
  }

  const token: TrendingToken = {
    chain: 'base',
    address: `farcaster:${cast.hash}`,
    symbol,
    name,
    description: params?.description ?? undefined,
    imageUrl: params?.imageUrl ?? undefined,
    volume1h: syntheticMomentum,
    swaps1h: 20,
    holderCount: 0,
    marketCap: 0,
    priceChange1h: 0,
    source: 'twitter', // Treated as high-intent social
    isExplicitDeploySignal: true,
    signalTimestamp: cast.timestamp,
    themeTags: Array.from(new Set(themeTags)),
  }

  if (xSignalSource) {
    token.xSignalSource = xSignalSource
  }

  return token
}

export async function fetchFarcasterDeploySignals(): Promise<TrendingToken[]> {
  const [clanker, bankr] = await Promise.all([
    fetchWarpcastSearch(CLANKER_QUERY),
    fetchWarpcastSearch(BANKR_QUERY),
  ])

  const allCasts = [...clanker, ...bankr]
  if (allCasts.length === 0) return []

  const extractionResults = await batchExtractDeploymentParameters(allCasts.map(c => c.text))
  
  const tokens: TrendingToken[] = []
  for (let i = 0; i < allCasts.length; i++) {
    const cast = allCasts[i]
    if (!cast) continue;
    const params = extractionResults[i] || null
    const token = castToTrendingToken(cast, params)
    if (token) tokens.push(token)
  }
  
  return tokens
}
