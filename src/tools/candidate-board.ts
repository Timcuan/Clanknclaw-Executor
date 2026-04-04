import { getConfig } from "../config.js";
import { fetchBaseActivity, fetchBaseActivityLanes } from "../discovery/base/ecosystem.js";
import {
  type BaseFlowPayload,
  buildBaseFlowPayloadFromSignals,
  buildBaseOpportunityBoardFromSignals,
} from "../discovery/base/opportunity-engine.js";
import { buildCopycatBoardFromCandidates } from "../discovery/copycat/engine.js";
import { buildCrossChainTrendingBoard, type GmgnChain } from "../discovery/crosschain/trending.js";
import { enrichCandidate } from "../discovery/shared/candidate-enrichment.js";
import { buildMarketIntelligence } from "../market-intelligence.js";
import { trackedWallets } from "../tracked-wallets.js";
import type { SelectionVerdict, TrendingToken } from "../types.js";
import { fetchFarcasterDeploySignals } from "./farcaster.js";
import { fetchGmgnNewPairs, fetchGmgnPumpFun } from "./screening.js";
import { MAX_COPYCAT_RESULTS } from "./tool-utils.js";
import { fetchTwitterDeploySignals } from "./twitter.js";

export function getCandidateKey(token: TrendingToken): string {
  return `${token.chain}:${token.address.toLowerCase()}`;
}

export async function buildCandidateBoard(
  chains: string[],
  options?: { crossChainCandidates?: TrendingToken[] },
): Promise<TrendingToken[]> {
  const config = await getConfig();
  const intelligence = await buildMarketIntelligence();
  const gmgnChains = chains.filter(
    (chain): chain is "sol" | "solana" | "bsc" | "base" =>
      chain === "sol" || chain === "solana" || chain === "bsc" || chain === "base",
  );
  const gmgnPairs: GmgnChain[] = gmgnChains.map((c) => (c === "solana" ? "sol" : (c as GmgnChain)));
  const crossChainCandidates = await buildCrossChainTrendingBoard(gmgnChains, {
    ...(options?.crossChainCandidates ? { providedCandidates: options.crossChainCandidates } : {}),
    minVolume: config.screening.minVolume1h,
    minHolderCount: config.screening.minHolderCount,
  });
  const results = await Promise.all([
    fetchFarcasterDeploySignals(),
    fetchTwitterDeploySignals(),
    fetchBaseActivity(),
    fetchGmgnPumpFun(),
    ...gmgnPairs.map((c) => fetchGmgnNewPairs(c)),
  ]);
  const candidates = [...crossChainCandidates, ...results.flat()];
  const ranked = new Map<string, TrendingToken>();

  const enrichedList = await Promise.all(
    candidates.map(async (token) => {
      const enriched = enrichCandidate(token, intelligence);
      if (!enriched) return null;
      if (enriched.chain === "base") {
        const { enrichCandidateWithContractAnalysis } = await import(
          "../discovery/shared/candidate-enrichment.js"
        );
        return enrichCandidateWithContractAnalysis(enriched);
      }
      return enriched;
    }),
  );

  for (const finalized of enrichedList) {
    if (!finalized) continue;
    const key = `${finalized.chain}:${finalized.address.toLowerCase()}`;
    const existing = ranked.get(key);
    const mergedEvidence = Array.from(
      new Set([
        ...(existing?.originEvidence ?? ([existing?.source].filter(Boolean) as string[])),
        ...(finalized.originEvidence ?? [finalized.source]),
      ]),
    );
    const merged: TrendingToken = {
      ...(existing ?? finalized),
      signalScore: Math.max(existing?.signalScore ?? 0, finalized.signalScore ?? 0),
      originEvidence: mergedEvidence,
      crossSourceCount: mergedEvidence.length,
      sourceConfidence:
        mergedEvidence.length >= 3 ? "high" : mergedEvidence.length === 2 ? "medium" : "low",
    };
    ranked.set(key, merged);
  }
  return Array.from(ranked.values()).sort((left, right) => {
    const verdictWeight = (value: SelectionVerdict | undefined): number =>
      value === "front-run" ? 5 : value === "watch" ? 2 : 0;
    const verdictDiff =
      verdictWeight(right.selectionVerdict) - verdictWeight(left.selectionVerdict);
    if (verdictDiff !== 0) return verdictDiff;

    // NEW LAUNCH BOOST: Prioritize ultra-fresh tokens with high Smart Money presence
    const getBaitScore = (t: TrendingToken) => {
      let score = t.signalScore ?? 0;
      if (t.isNewLaunch) {
        score += 30; // Base boost for fresh tokens
        if ((t.smartWalletCount ?? 0) >= 5) score += 50; // Massive boost for Smart Money cluster
        if ((t.swaps1h ?? 0) > 100) score += 20; // Velocity boost
      }
      return score;
    };

    const baitDiff = getBaitScore(right) - getBaitScore(left);
    if (baitDiff !== 0) return baitDiff;

    const baseFitDiff = (right.baseFitScore ?? 0) - (left.baseFitScore ?? 0);
    if (baseFitDiff !== 0) return baseFitDiff;
    return (right.signalScore ?? 0) - (left.signalScore ?? 0);
  });
}

export async function buildBaseFlowBoard(limit = 8): Promise<TrendingToken[]> {
  const baseTokens = await fetchBaseActivity();
  const wallets = await trackedWallets.listAll();
  return await buildBaseOpportunityBoardFromSignals(baseTokens, wallets, limit);
}

export async function buildBaseFlowPayload(limit = 8): Promise<BaseFlowPayload> {
  const baseActivity = await fetchBaseActivityLanes();
  const wallets = await trackedWallets.listAll();
  return await buildBaseFlowPayloadFromSignals(baseActivity.merged, wallets, limit, {
    generatedAt: baseActivity.generatedAt,
    laneSummary: {
      newPair: baseActivity.merged.filter((candidate) => candidate.signalTimestamp !== undefined)
        .length,
      volumeBurst: baseActivity.lanes.volumeBurst.length,
      smartWalletIn: baseActivity.lanes.smartWalletIn.length,
      xTagged: baseActivity.lanes.xTagged.length,
    },
  });
}

export async function buildCopycatBoard(chains: string[]): Promise<TrendingToken[]> {
  const allCandidates = await buildCandidateBoard(chains);
  return buildCopycatBoardFromCandidates(allCandidates).slice(0, MAX_COPYCAT_RESULTS);
}
