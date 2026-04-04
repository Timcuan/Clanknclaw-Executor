import { state } from '../../state.js'
import { trackedWallets } from '../../tracked-wallets.js'
import { tokenMemory } from '../../token-memory.js'
import { candidateMemory } from '../../candidate-memory.js'
import { buildMarketIntelligence } from '../../market-intelligence.js'
import { getSourceHealth } from '../../source-health.js'
import { resolveTokenMetadata } from '../../metadata-resolver.js'
import { fetchRelayShortlist, isRelayEnabled } from '../../relay-client.js'
import { persistRuntimeHealthSnapshot } from '../../runtime-health.js'
import { searchNitter } from '../nitter.js'
import { buildBaseFlowPayload, buildCandidateBoard, buildCopycatBoard, getCandidateKey } from '../candidate-board.js'
import { fetchGmgnTokenData, fetchTokensBySymbol } from '../screening.js'
import { MAX_BASE_SHORTLIST_RESULTS, MAX_TRENDING_RESULTS, MAX_TWEETS_RETURNED, getStringArg, getStringArrayArg } from '../tool-utils.js'
import type { ToolHandler } from '../executor.js'
import type { TrendingToken } from '../../types.js'
import type { RelayFetchResult } from '../../relay-client.js'

function buildRelayHealthPatch(result: RelayFetchResult, attemptedAt: number) {
  const enabled = isRelayEnabled()
  const base = {
    enabled,
    lastAttemptAt: attemptedAt,
    lastLatencyMs: result.latencyMs ?? null,
  }

  if (!enabled) {
    return {
      ...base,
      status: 'disabled' as const,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastLatencyMs: null,
      lastError: null,
    }
  }

  if (result.status === 'success') {
    return {
      ...base,
      status: 'healthy' as const,
      lastSuccessAt: attemptedAt,
      lastError: null,
    }
  }

  if (result.status === 'stale') {
    return {
      ...base,
      status: 'stale' as const,
      lastSuccessAt: null,
      lastError: result.error,
    }
  }

  return {
    ...base,
    status: 'failed' as const,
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
  source: string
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
    source: (['gmgn', 'pumpfun', 'twitter', 'base'].includes(candidate.source) ? candidate.source : 'gmgn') as TrendingToken['source'],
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
        ? [...relayResult.payload.candidates, ...(relayResult.payload.socialSignals || [])].map(toRelayTrendingToken)
        : undefined
    
    // If relay was "soft-stale", we still use candidates but warn the agent
    const relayWarning = relayResult.isSoftStale 
      ? "Note: Cross-chain candidates are 'soft-stale' (60s grace period active). Smart money signals may be slightly delayed." 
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
    const freshShortlist = [...alwaysInclude, ...pooledToShow].map((token) => {
      // Prioritize GMGN/Dex detailed data for Golden Metadata
      const metadata = token.goldenMetadata || {
        name: token.name,
        symbol: token.symbol,
        description: token.description || `Deployment of ${token.symbol} on Base.`,
        imageUrl: token.imageUrl || '',
      }
      return {
        ...token,
        goldenMetadata: metadata,
        deployable: token.deployable ?? true,
      }
    })

    // Auto-mark presented tokens so they are suppressed next time
    const keysToMark = freshShortlist.map(getCandidateKey)
    if (keysToMark.length > 0) {
      await candidateMemory.markCandidatesPresented(keysToMark)
    }

    return {
      candidates: freshShortlist,
      relayWarning,
    }
  },

  async get_copycat_candidates(args) {
    const chains = getStringArrayArg(args, 'chains') ?? ['sol', 'bsc']
    return buildCopycatBoard(chains)
  },

  async get_base_flow() {
    return buildBaseFlowPayload()
  },

  async search_nitter(args) {
    const query = getStringArg(args, 'query')
    if (!query) throw new Error('Query is required')
    return searchNitter(query)
  },

  async search_tokens_by_symbol(args) {
    const symbol = getStringArg(args, 'symbol')
    const chain = getStringArg(args, 'chain')
    if (!symbol) throw new Error('Symbol is required')
    return fetchTokensBySymbol(symbol, chain)
  },

  async get_source_health() {
    return getSourceHealth()
  },

  async get_pending_rewards(args) {
    const tokenAddress = getStringArg(args, 'tokenAddress')
    if (!tokenAddress) throw new Error('tokenAddress is required')
    const { getTokenRewards } = await import('../deployer.js')
    const rewards = await getTokenRewards(tokenAddress as `0x${string}`)
    return {
      tokenAddress,
      pendingRewardsWei: rewards.toString(),
      pendingRewardsETH: (Number(rewards) / 1e18).toString(),
      claimable: rewards > 0n,
    }
  },
}
