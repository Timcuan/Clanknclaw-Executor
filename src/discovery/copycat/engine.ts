import type { TrendingToken } from '../../types.js'

function buildExactMirrorRationale(token: TrendingToken): string {
  const parts = ['Exact mirror candidate']
  if (token.confidenceSummary) parts.push(token.confidenceSummary)
  if ((token.nextLikelyTickers ?? []).length > 0) {
    parts.push(`Likely follow-ons: ${(token.nextLikelyTickers ?? []).slice(0, 3).join(', ')}`)
  }
  return parts.join('. ')
}

export function isExactMirrorCandidate(token: TrendingToken): boolean {
  if (token.chain === 'base') return false
  if (token.selectionVerdict === 'skip') return false
  if (token.signalTier === 'low') return false
  if ((token.blockers ?? []).includes('cooling_meta')) return false
  if ((token.blockers ?? []).includes('timing_not_compelling')) return false
  if (!token.imageUrl) return false
  return true
}

export function buildCopycatBoardFromCandidates(candidates: TrendingToken[]): TrendingToken[] {
  return candidates
    .filter(isExactMirrorCandidate)
    .map((token) => ({
      ...token,
      copycatReady: true,
      copycatRationale: buildExactMirrorRationale(token),
    }))
}
