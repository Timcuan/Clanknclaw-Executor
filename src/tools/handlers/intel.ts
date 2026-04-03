import { state } from '../../state.js'
import { trackedWallets } from '../../tracked-wallets.js'
import { tokenMemory } from '../../token-memory.js'
import { candidateMemory } from '../../candidate-memory.js'
import { buildMarketIntelligence } from '../../market-intelligence.js'
import { getSourceHealth } from '../../source-health.js'
import { resolveTokenMetadata } from '../../metadata-resolver.js'
import { fetchRelayShortlist, isRelayEnabled } from '../../relay-client.js'
import { persistRuntimeHealthSnapshot } from '../../runtime-health.js'
import { searchTweets } from '../twitter.js'
import { buildBaseFlowPayload, buildCandidateBoard, buildCopycatBoard, getCandidateKey } from '../candidate-board.js'
import { MAX_BASE_SHORTLIST_RESULTS, MAX_TRENDING_RESULTS, MAX_TWEETS_RETURNED, getStringArg, getStringArrayArg } from '../tool-utils.js'
import type { Address } from 'viem'
import type { ToolHandler } from '../executor.js'
import type { TrendingToken } from '../../types.js'
import type { RelayFetchResult } from '../../relay-client.js'

function buildRelayHealthPatch(result: RelayFetchResult, attemptedAt: number) {
  const enabled = isRelayEnabled()
  if (!enabled) {
    return {
      enabled: false,
      status: 'disabled' as const,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
    }
  }

  if (result.status === 'success') {
    return {
      enabled: true,
      status: 'healthy' as const,
      lastAttemptAt: attemptedAt,
      lastSuccessAt: attemptedAt,
      lastError: null,
    }
  }

  if (result.status === 'stale') {
    return {
      enabled: true,
      status: 'stale' as const,
      lastAttemptAt: attemptedAt,
      lastSuccessAt: null,
      lastError: result.error,
    }
  }

  if (result.status === 'disabled') {
    return {
      enabled: false,
      status: 'disabled' as const,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
    }
  }

  return {
    enabled: true,
    status: 'failed' as const,
    lastAttemptAt: attemptedAt,
    lastSuccessAt: null,
    lastError: result.error,
  }
}

function toRelayTrendingToken(candidate: {
  chain: 'solana' | 'bsc' | 'base'
  address: string
  symbol: string
  name: string
  volume1h: number
  swaps1h: number
  holderCount: number
  marketCap: number
  priceChange1h: number
  source: 'dexscreener' | 'geckoterminal' | 'twitter' | 'base' | 'gmgn' | 'pumpfun'
  originEvidence?: string[] | undefined
  signalTimestamp?: number | undefined
  imageUrl?: string | undefined
  description?: string | undefined
  socialLinks?: {
    website?: string | undefined
    twitter?: string | undefined
    telegram?: string | undefined
  } | undefined
}): TrendingToken {
  const token: TrendingToken = {
    chain: candidate.chain,
    address: candidate.address,
    symbol: candidate.symbol,
    name: candidate.name,
    volume1h: candidate.volume1h,
    swaps1h: candidate.swaps1h,
    holderCount: candidate.holderCount,
    marketCap: candidate.marketCap,
    priceChange1h: candidate.priceChange1h,
    source: candidate.source,
  }
  if (candidate.originEvidence !== undefined) token.originEvidence = candidate.originEvidence
  if (candidate.signalTimestamp !== undefined) token.signalTimestamp = candidate.signalTimestamp
  if (candidate.imageUrl !== undefined) token.imageUrl = candidate.imageUrl
  if (candidate.description !== undefined) token.description = candidate.description
  if (candidate.socialLinks !== undefined) token.socialLinks = candidate.socialLinks
  return token
}

export const intelToolHandlers: Record<string, ToolHandler> = {
  async fetch_trending_tokens(args) {
    const chains = getStringArrayArg(args, 'chains') ?? ['sol', 'bsc']
    const attemptedAt = Date.now()
    const relayResult = await fetchRelayShortlist()
    await persistRuntimeHealthSnapshot({
      relay: buildRelayHealthPatch(relayResult, attemptedAt),
    })
    const relayCandidates =
      relayResult.status === 'success' && relayResult.payload !== null
        ? relayResult.payload.candidates.map(toRelayTrendingToken)
        : undefined
    const allCandidates = await buildCandidateBoard(chains, {
      ...(relayCandidates !== undefined ? { crossChainCandidates: relayCandidates } : {}),
    })
    const baseShortlist = allCandidates
      .filter((token) => token.chain === 'base' && token.isExplicitDeploySignal === true)
      .slice(0, Math.min(2, MAX_BASE_SHORTLIST_RESULTS))
    const crossChainShortlist = allCandidates
      .filter((token) => token.chain !== 'base')
      .slice(0, MAX_TRENDING_RESULTS - baseShortlist.length)
    const shortlist = [...baseShortlist, ...crossChainShortlist]
    const alwaysInclude = shortlist.filter((token) => token.isExplicitDeploySignal === true)
    const candidatePooled = shortlist.filter((token) => !token.isExplicitDeploySignal)
    const freshKeys = await candidateMemory.filterFreshCandidates(candidatePooled.map(getCandidateKey))
    let pooledToShow = candidatePooled.filter((token) => freshKeys.includes(getCandidateKey(token)))
    if (pooledToShow.length === 0 && candidatePooled.length > 0) {
      const crossChain = candidatePooled.filter((token) => token.chain !== 'base')
      pooledToShow = (crossChain.length > 0 ? crossChain : candidatePooled).slice(0, 4)
    }
    const freshShortlist = [...alwaysInclude, ...pooledToShow]
    await candidateMemory.markCandidatesPresented(pooledToShow.map(getCandidateKey))
    return freshShortlist
  },

  async get_copycat_candidates(args) {
    const chains = getStringArrayArg(args, 'chains') ?? ['sol', 'bsc']
    return buildCopycatBoard(chains)
  },

  async get_token_data(args) {
    const chain = getStringArg(args, 'chain')
    const address = getStringArg(args, 'address') ?? ''
    return resolveTokenMetadata(address, chain)
  },

  async search_twitter(args) {
    return searchTweets(getStringArg(args, 'query') ?? '', MAX_TWEETS_RETURNED)
  },

  async check_deploy_history(args) {
    const deployed = await state.listTokens()
    const sourceSymbol = getStringArg(args, 'sourceSymbol') ?? ''
    const sourceChain = getStringArg(args, 'sourceChain') ?? ''
    const matching = deployed.filter(
      (token) => token.sourceTokenSymbol.toUpperCase() === sourceSymbol.toUpperCase() && token.sourceChain === sourceChain,
    )
    return Promise.all(
      matching.map(async (token) => ({
        address: token.address,
        symbol: token.symbol,
        status: token.status,
        sourceChain: token.sourceChain,
        sourceTokenSymbol: token.sourceTokenSymbol,
        deployedAt: token.deployedAt,
        lastChecked: token.lastChecked,
        totalFeesClaimedETH: token.totalFeesClaimedETH,
        volume24h: token.volume24h,
        snapshotCount: (await tokenMemory.getHistory(token.address)).length,
      })),
    )
  },

  async select_tracked_wallet(args) {
    const tags = args['preferredTags'] as string[] | undefined
    return trackedWallets.selectWallet({
      ...(tags !== undefined ? { preferredTags: tags } : {}),
      excludeRecentHours: 48,
    })
  },

  async get_source_health() {
    return getSourceHealth()
  },

  async get_base_flow() {
    return buildBaseFlowPayload()
  },

  async get_market_intelligence() {
    return buildMarketIntelligence()
  },
}
