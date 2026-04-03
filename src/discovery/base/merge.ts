import type { TrendingToken } from '../../types.js'
import { sortBaseActivity } from './scoring.js'

export function mergeBaseToken(existing: TrendingToken | undefined, incoming: TrendingToken): TrendingToken {
  if (existing === undefined) {
    return {
      ...incoming,
      chain: 'base',
      source: 'base',
      originEvidence: Array.from(new Set([...(incoming.originEvidence ?? [incoming.source])])),
    }
  }

  const candidate = (incoming.signalTimestamp ?? 0) > (existing.signalTimestamp ?? 0) ? incoming : existing
  const mergedTags = Array.from(new Set([...(existing.themeTags ?? []), ...(incoming.themeTags ?? [])]))
  const mergedEvidence = Array.from(
    new Set([
      ...(existing.originEvidence ?? [existing.source]),
      ...(incoming.originEvidence ?? [incoming.source]),
    ]),
  )

  return {
    ...candidate,
    chain: 'base',
    source: 'base',
    volume1h: Math.max(existing.volume1h, incoming.volume1h),
    swaps1h: Math.max(existing.swaps1h, incoming.swaps1h),
    holderCount: Math.max(existing.holderCount, incoming.holderCount),
    marketCap: Math.max(existing.marketCap, incoming.marketCap),
    themeTags: mergedTags,
    originEvidence: mergedEvidence,
    crossSourceCount: mergedEvidence.length,
    sourceConfidence: mergedEvidence.length >= 3 ? 'high' : mergedEvidence.length === 2 ? 'medium' : 'low',
    ...(() => {
      const latestSignalTimestamp = Math.max(existing.signalTimestamp ?? 0, incoming.signalTimestamp ?? 0)
      return latestSignalTimestamp > 0 ? { signalTimestamp: latestSignalTimestamp } : {}
    })(),
  }
}

export function buildMergedBaseActivity(tokens: TrendingToken[]): TrendingToken[] {
  const byAddress = new Map<string, TrendingToken>()
  for (const token of tokens) {
    const current = byAddress.get(token.address)
    byAddress.set(token.address, mergeBaseToken(current, token))
  }
  return sortBaseActivity(Array.from(byAddress.values()))
}
