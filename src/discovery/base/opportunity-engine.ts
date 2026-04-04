import type { BaseFactory, TrackedWallet, TrendingToken } from "../../types.js";

const SUPPORTED_BASE_FACTORIES: BaseFactory[] = ["bankr", "clanker", "zora", "doppler", "virtual"];
const NEW_PAIR_WINDOW_MINUTES = 20;
const BURST_MIN_VOLUME_1H = 8000;
const BURST_MIN_SWAPS_1H = 18;

export interface BaseFlowPayload {
  generatedAt: number;
  candidates: TrendingToken[];
  factories: BaseFactory[];
  laneSummary: {
    newPair: number;
    volumeBurst: number;
    smartWalletIn: number;
    xTagged: number;
  };
}

function inferBaseFactory(token: TrendingToken): BaseFactory | null {
  const tags = new Set((token.themeTags ?? []).map((tag) => tag.toLowerCase()));
  for (const factory of SUPPORTED_BASE_FACTORIES) {
    if (tags.has(factory)) return factory;
  }
  return null;
}

function getPairAgeMinutes(token: TrendingToken): number | null {
  if (token.signalTimestamp === undefined) return null;
  return Math.max(0, Math.floor((Date.now() - token.signalTimestamp) / 60_000));
}

function inferSmartWalletMatches(
  token: TrendingToken,
  wallets: TrackedWallet[],
): Array<{ label: string; category: string }> {
  const tags = new Set((token.themeTags ?? []).map((tag) => tag.toLowerCase()));
  const evidence = new Set((token.originEvidence ?? []).map((item) => item.toLowerCase()));

  return wallets
    .filter((wallet) => {
      const address = wallet.address.toLowerCase();
      return (
        tags.has(`wallet:${address}`) ||
        tags.has(`smart_wallet:${address}`) ||
        evidence.has(`wallet:${address}`) ||
        evidence.has(address)
      );
    })
    .map((wallet) => ({ label: wallet.label, category: wallet.category }));
}

function computeSignalTier(
  laneCount: number,
  hasVolumeBurst: boolean,
  smartWalletIn: boolean,
): "high" | "medium" | "low" {
  if (laneCount >= 3 || (hasVolumeBurst && smartWalletIn)) return "high";
  if (laneCount >= 2) return "medium";
  return "low";
}

function computeDeployUrgency(
  signalTier: "high" | "medium" | "low",
  xSignalSource: "bankr" | "clanker" | undefined,
  hasVolumeBurst: boolean,
  smartWalletIn: boolean,
): "immediate" | "review" | "skip" {
  if (xSignalSource !== undefined || (signalTier === "high" && (hasVolumeBurst || smartWalletIn))) {
    return "immediate";
  }
  if (signalTier === "medium") return "review";
  return "skip";
}

function computeSignalScore(
  isNewPair: boolean,
  hasVolumeBurst: boolean,
  smartWalletIn: boolean,
  xSignalSource: TrendingToken["xSignalSource"],
  pairAgeMinutes: number | null,
  smartWalletCount: number = 0,
  narrativeScore: number = 0,
): number {
  let score = 0;
  if (isNewPair) score += 35;
  if (hasVolumeBurst) score += 35;
  if (smartWalletIn) score += 35 + (smartWalletCount > 1 ? 30 : 0); // Doubled cluster bonus
  if (xSignalSource === "bankr" || xSignalSource === "clanker") score += 40;
  if (pairAgeMinutes !== null) score += Math.max(0, 20 - Math.min(pairAgeMinutes, 20));
  score += narrativeScore;
  return score;
}

export async function buildBaseOpportunityBoardFromSignals(
  signals: TrendingToken[],
  trackedWallets: TrackedWallet[],
  limit = 8,
): Promise<TrendingToken[]> {
  const candidates: Array<TrendingToken | null> = await Promise.all(
    signals
      .filter((token) => token.chain === "base")
      .map(async (token) => {
        const baseFactory = inferBaseFactory(token);
        if (baseFactory === null) return null;

        const pairAgeMinutes = getPairAgeMinutes(token);
        const isNewPair = pairAgeMinutes !== null && pairAgeMinutes <= NEW_PAIR_WINDOW_MINUTES;
        const hasVolumeBurst =
          token.volume1h >= BURST_MIN_VOLUME_1H && token.swaps1h >= BURST_MIN_SWAPS_1H;
        const smartWalletMatches = inferSmartWalletMatches(token, trackedWallets);
        const smartWalletIn = smartWalletMatches.length > 0;
        const whaleCount = smartWalletMatches.filter((m) => m.category === "base_whale").length;

        const tags = new Set((token.themeTags ?? []).map((tag) => tag.toLowerCase()));
        const xSignalSource =
          tags.has("x_tag_bankr") || tags.has("bankrbot")
            ? "bankr"
            : tags.has("x_tag_clanker") || tags.has("clankerdeploy")
              ? "clanker"
              : undefined;

        const laneCount = [
          isNewPair,
          hasVolumeBurst,
          smartWalletIn,
          xSignalSource !== undefined,
        ].filter(Boolean).length;
        const signalTier = computeSignalTier(laneCount, hasVolumeBurst, smartWalletIn);
        const deployUrgency = computeDeployUrgency(
          signalTier,
          xSignalSource,
          hasVolumeBurst,
          smartWalletIn,
        );

        // Narrative boost based on tags
        let narrativeScore = 0;
        if (tags.has("ai") || tags.has("agent") || tags.has("virtual")) narrativeScore += 15;
        if (tags.has("meme") && tags.has("viral")) narrativeScore += 10;

        const signalScore = computeSignalScore(
          isNewPair,
          hasVolumeBurst,
          smartWalletIn,
          xSignalSource,
          pairAgeMinutes,
          smartWalletMatches.length,
          narrativeScore,
        );

        const candidate: TrendingToken = {
          ...token,
          source: "base",
          baseFactory,
          isNewPair,
          ...(pairAgeMinutes !== null ? { pairAgeMinutes } : {}),
          hasVolumeBurst,
          smartWalletIn,
          ...(smartWalletMatches.length > 0
            ? { smartWalletMatches: smartWalletMatches.map((m) => m.label) }
            : { smartWalletMatches: [] }),
          ...(whaleCount > 0 ? { whaleCount } : {}),
          ...(xSignalSource !== undefined ? { xSignalSource } : {}),
          signalTier,
          deployUrgency,
          signalScore,
          isExplicitDeploySignal: xSignalSource !== undefined,
          deployable: deployUrgency !== "skip",
          reasonCodes: [
            ...(isNewPair ? ["new_pair"] : []),
            ...(hasVolumeBurst ? ["volume_burst"] : []),
            ...(smartWalletIn ? ["smart_wallet_in"] : []),
            ...(whaleCount > 1 ? ["whale_cluster"] : whaleCount === 1 ? ["whale_in"] : []),
            ...(xSignalSource !== undefined ? [`x_tag_${xSignalSource}`] : []),
          ],
          confidenceSummary: `Base ${baseFactory} candidate with ${laneCount} deterministic lane(s); ${deployUrgency} action.${whaleCount > 1 ? ` DETECTED WHALE CLUSTER (${whaleCount}).` : ""}`,
        };

        const { enrichCandidateWithContractAnalysis } = (await import(
          "../shared/candidate-enrichment.js"
        )) as unknown as {
          enrichCandidateWithContractAnalysis: (t: TrendingToken) => Promise<TrendingToken>;
        };
        return enrichCandidateWithContractAnalysis(candidate);
      }),
  );

  return candidates
    .filter((token): token is TrendingToken => token !== null)
    .sort((left, right) => {
      const scoreDiff = (right.signalScore ?? 0) - (left.signalScore ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      return (
        (left.pairAgeMinutes ?? Number.MAX_SAFE_INTEGER) -
        (right.pairAgeMinutes ?? Number.MAX_SAFE_INTEGER)
      );
    })
    .slice(0, limit);
}

export async function buildBaseFlowPayloadFromSignals(
  signals: TrendingToken[],
  trackedWallets: TrackedWallet[],
  limit = 8,
  options?: {
    generatedAt?: number;
    laneSummary?: BaseFlowPayload["laneSummary"];
  },
): Promise<BaseFlowPayload> {
  const candidates = await buildBaseOpportunityBoardFromSignals(signals, trackedWallets, limit);
  return {
    generatedAt: options?.generatedAt ?? Date.now(),
    candidates,
    factories: Array.from(
      new Set(
        candidates
          .map((candidate) => candidate.baseFactory)
          .filter((factory): factory is BaseFactory => factory !== undefined),
      ),
    ),
    laneSummary: options?.laneSummary ?? {
      newPair: candidates.filter((candidate) => candidate.isNewPair === true).length,
      volumeBurst: candidates.filter((candidate) => candidate.hasVolumeBurst === true).length,
      smartWalletIn: candidates.filter((candidate) => candidate.smartWalletIn === true).length,
      xTagged: candidates.filter((candidate) => candidate.xSignalSource !== undefined).length,
    },
  };
}
