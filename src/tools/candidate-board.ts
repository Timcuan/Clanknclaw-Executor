import { buildMarketIntelligence } from '../market-intelligence.js'
import { getConfig } from '../config.js'
import { buildCrossChainTrendingBoard } from '../discovery/crosschain/trending.js'
import { enrichCandidate } from '../discovery/shared/candidate-enrichment.js'
import { fetchSocialDeploySignals } from './twitter.js'
import { fetchBaseActivity, fetchBaseActivityLanes } from '../discovery/base/ecosystem.js'
import { buildCopycatBoardFromCandidates } from '../discovery/copycat/engine.js'
import { trackedWallets } from '../tracked-wallets.js'
import { buildBaseFlowPayloadFromSignals, buildBaseOpportunityBoardFromSignals, type BaseFlowPayload } from '../discovery/base/opportunity-engine.js'
import type { SelectionVerdict, TrendingToken } from '../types.js'
import { MAX_COPYCAT_RESULTS } from './tool-utils.js'

export function getCandidateKey(token: TrendingToken): string {
  return `${token.chain}:${token.address.toLowerCase()}`
}

export async function buildCandidateBoard(
  chains: string[],
  options?: { crossChainCandidates?: TrendingToken[] },
): Promise<TrendingToken[]> {
  const config = await getConfig()
  const intelligence = await buildMarketIntelligence()
  const gmgnChains = chains.filter((chain): chain is 'sol' | 'bsc' => chain === 'sol' || chain === 'bsc')
  const crossChainCandidates = await buildCrossChainTrendingBoard(gmgnChains, {
    ...(options?.crossChainCandidates ? { providedCandidates: options.crossChainCandidates } : {}),
    minVolume: config.screening.minVolume1h,
    minHolderCount: config.screening.minHolderCount,
  })
  const results = await Promise.all([fetchSocialDeploySignals(), fetchBaseActivity()])
  const candidates = [...crossChainCandidates, ...results.flat()]
  const ranked = new Map<string, TrendingToken>()

  const enrichedList = await Promise.all(
    candidates.map(async (token) => {
      const enriched = enrichCandidate(token, intelligence)
      if (!enriched) return null
      if (enriched.chain === 'base') {
        const { enrichCandidateWithContractAnalysis } = await import('../discovery/shared/candidate-enrichment.js')
        return enrichCandidateWithContractAnalysis(enriched)
      }
      return enriched
    }),
  )

  for (const finalized of enrichedList) {
    if (!finalized) continue
    const key = `${finalized.chain}:${finalized.address.toLowerCase()}`
    const existing = ranked.get(key)
    const mergedEvidence = Array.from(
      new Set([
        ...(existing?.originEvidence ?? ([existing?.source].filter(Boolean) as string[])),
        ...(finalized.originEvidence ?? [finalized.source]),
      ]),
    )
    const merged: TrendingToken = {
      ...(existing ?? finalized),
      ...(existing?.signalScore ?? -1 < (finalized.signalScore ?? 0) ? finalized : existing ?? finalized),
      originEvidence: mergedEvidence,
      crossSourceCount: mergedEvidence.length,
      sourceConfidence: mergedEvidence.length >= 3 ? 'high' : mergedEvidence.length === 2 ? 'medium' : 'low',
    }
    ranked.set(key, merged)
  }
  return Array.from(ranked.values()).sort((left, right) => {
    const verdictWeight = (value: SelectionVerdict | undefined): number =>
      value === 'front-run' ? 2 : value === 'watch' ? 1 : 0
    const verdictDiff = verdictWeight(right.selectionVerdict) - verdictWeight(left.selectionVerdict)
    if (verdictDiff !== 0) return verdictDiff
    const baseFitDiff = (right.baseFitScore ?? 0) - (left.baseFitScore ?? 0)
    if (baseFitDiff !== 0) return baseFitDiff
    const freshnessDiff = (right.freshnessScore ?? 0) - (left.freshnessScore ?? 0)
    if (freshnessDiff !== 0) return freshnessDiff
    return (right.signalScore ?? 0) - (left.signalScore ?? 0)
  })
}

export async function buildBaseFlowBoard(limit = 8): Promise<TrendingToken[]> {
  const baseTokens = await fetchBaseActivity()
  const wallets = await trackedWallets.listAll()
  return await buildBaseOpportunityBoardFromSignals(baseTokens, wallets, limit)
}

export async function buildBaseFlowPayload(limit = 8): Promise<BaseFlowPayload> {
  const baseActivity = await fetchBaseActivityLanes()
  const wallets = await trackedWallets.listAll()
  return await buildBaseFlowPayloadFromSignals(baseActivity.merged, wallets, limit, {
    generatedAt: baseActivity.generatedAt,
    laneSummary: {
      newPair: baseActivity.merged.filter((candidate) => candidate.signalTimestamp !== undefined).length,
      volumeBurst: baseActivity.lanes.volumeBurst.length,
      smartWalletIn: baseActivity.lanes.smartWalletIn.length,
      xTagged: baseActivity.lanes.xTagged.length,
    },
  })
}

export async function buildCopycatBoard(chains: string[]): Promise<TrendingToken[]> {
  const allCandidates = await buildCandidateBoard(chains)
  return buildCopycatBoardFromCandidates(allCandidates).slice(0, MAX_COPYCAT_RESULTS)
}
