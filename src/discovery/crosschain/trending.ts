import type { TrendingToken } from '../../types.js'
import {
  fetchDexscreenerBoosts,
  fetchDexscreenerLatestProfiles,
  fetchGeckoTerminalTrending,
  fetchGmgnTrending,
} from '../../tools/screening.js'

const STRONG_ONCHAIN_VOLUME_USD = 5_000
const STRONG_ONCHAIN_SWAPS = 10

function getCandidateKey(token: TrendingToken): string {
  return `${token.chain}:${token.address.toLowerCase()}`
}

function sortCrossChainTrending(tokens: TrendingToken[]): TrendingToken[] {
  return [...tokens].sort((left, right) => {
    const volumeDiff = right.volume1h - left.volume1h
    if (volumeDiff !== 0) return volumeDiff
    const swapsDiff = right.swaps1h - left.swaps1h
    if (swapsDiff !== 0) return swapsDiff
    return right.priceChange1h - left.priceChange1h
  })
}

function shouldUseFallback(tokens: TrendingToken[]): boolean {
  return (
    tokens.length === 0 ||
    tokens.every((token) => token.volume1h < STRONG_ONCHAIN_VOLUME_USD && token.swaps1h < STRONG_ONCHAIN_SWAPS)
  )
}

export async function buildCrossChainTrendingBoard(
  chains: Array<'sol' | 'bsc'>,
  options?: {
    providedCandidates?: TrendingToken[]
    minVolume?: number
    minHolderCount?: number
  },
): Promise<TrendingToken[]> {
  const dexChainMap: Record<'sol' | 'bsc', 'solana' | 'bsc'> = { sol: 'solana', bsc: 'bsc' }
  let crossChainCandidates = options?.providedCandidates

  if (!crossChainCandidates) {
    const gmgnResults = await Promise.all(
      chains.map((chain) => {
        const filters: { minVolume?: number; minHolderCount?: number } = {}
        if (options?.minVolume !== undefined) filters.minVolume = options.minVolume
        if (options?.minHolderCount !== undefined) filters.minHolderCount = options.minHolderCount
        return fetchGmgnTrending(chain, '1h', filters)
      }),
    )
    crossChainCandidates = gmgnResults.flat()
  }

  if (shouldUseFallback(crossChainCandidates)) {
    const fallbackResults = await Promise.all([
      ...chains.map((chain) => fetchDexscreenerLatestProfiles(dexChainMap[chain])),
      ...chains.map((chain) => fetchDexscreenerBoosts(dexChainMap[chain])),
      ...chains.map((chain) => fetchGeckoTerminalTrending(dexChainMap[chain])),
    ]).then((result) => result.flat())
    crossChainCandidates = [...crossChainCandidates, ...fallbackResults]
  }

  const uniqueMap = new Map<string, TrendingToken>()
  for (const token of crossChainCandidates) uniqueMap.set(getCandidateKey(token), token)
  return sortCrossChainTrending(Array.from(uniqueMap.values()))
}
