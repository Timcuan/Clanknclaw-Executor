import type { TrendingToken } from "../../types.js";
import { sortBaseActivity } from "./scoring.js";

export function mergeBaseToken(
  existing: TrendingToken | undefined,
  incoming: TrendingToken,
): TrendingToken {
  if (existing === undefined) {
    return {
      ...incoming,
      chain: "base",
      source: "base",
      originEvidence: Array.from(new Set([...(incoming.originEvidence ?? [incoming.source])])),
    };
  }

  // Heuristic: Prefer the candidate with richer metadata or higher intent
  const hasRichMetadata = (t: TrendingToken) => Boolean(t.imageUrl || t.description);
  const isSocial = (t: TrendingToken) =>
    (t.themeTags ?? []).some((tag) => ["twitter", "farcaster"].includes(tag));

  let candidate: TrendingToken;
  if (hasRichMetadata(incoming) && !hasRichMetadata(existing)) {
    candidate = incoming;
  } else if (!hasRichMetadata(incoming) && hasRichMetadata(existing)) {
    candidate = existing;
  } else if (isSocial(incoming) && !isSocial(existing)) {
    candidate = incoming;
  } else {
    candidate =
      (incoming.signalTimestamp ?? 0) > (existing.signalTimestamp ?? 0) ? incoming : existing;
  }

  const mergedTags = Array.from(
    new Set([...(existing.themeTags ?? []), ...(incoming.themeTags ?? [])]),
  );
  const mergedEvidence = Array.from(
    new Set([
      ...(existing.originEvidence ?? [existing.source]),
      ...(incoming.originEvidence ?? [incoming.source]),
    ]),
  );

  return {
    ...candidate,
    chain: "base",
    source: "base",
    volume1h: Math.max(existing.volume1h, incoming.volume1h),
    swaps1h: Math.max(existing.swaps1h, incoming.swaps1h),
    holderCount: Math.max(existing.holderCount, incoming.holderCount),
    marketCap: Math.max(existing.marketCap, incoming.marketCap),
    themeTags: mergedTags,
    originEvidence: mergedEvidence,
    crossSourceCount: mergedEvidence.length,
    sourceConfidence:
      mergedEvidence.length >= 3 ? "high" : mergedEvidence.length === 2 ? "medium" : "low",
    ...(() => {
      const latestSignalTimestamp = Math.max(
        existing.signalTimestamp ?? 0,
        incoming.signalTimestamp ?? 0,
      );
      return latestSignalTimestamp > 0 ? { signalTimestamp: latestSignalTimestamp } : {};
    })(),
  };
}

export function mergeCandidates(existing: TrendingToken, incoming: TrendingToken): TrendingToken {
  const newer =
    (incoming.signalTimestamp ?? 0) > (existing.signalTimestamp ?? 0) ? incoming : existing;
  const older = newer === incoming ? existing : incoming;

  return {
    ...newer,
    // Scores: take max (best signal wins)
    signalScore: Math.max(existing.signalScore ?? 0, incoming.signalScore ?? 0),
    baseFitScore: Math.max(existing.baseFitScore ?? 0, incoming.baseFitScore ?? 0),
    catalystScore: Math.max(existing.catalystScore ?? 0, incoming.catalystScore ?? 0),
    // holderCount: average (not inflated)
    holderCount: Math.round(((existing.holderCount ?? 0) + (incoming.holderCount ?? 0)) / 2),
    // volume/swaps: take max (peak activity)
    volume1h: Math.max(existing.volume1h ?? 0, incoming.volume1h ?? 0),
    swaps1h: Math.max(existing.swaps1h ?? 0, incoming.swaps1h ?? 0),
    // Arrays: union deduplicated
    riskFlags: Array.from(new Set([...(existing.riskFlags ?? []), ...(incoming.riskFlags ?? [])])),
    themeTags: Array.from(new Set([...(existing.themeTags ?? []), ...(incoming.themeTags ?? [])])),
    originEvidence: Array.from(
      new Set([...(existing.originEvidence ?? []), ...(incoming.originEvidence ?? [])]),
    ),
    // String fields: prefer newer, fall back to older
    ...(older.signalTier && !newer.signalTier ? { signalTier: older.signalTier } : {}),
    ...(older.deployUrgency && !newer.deployUrgency ? { deployUrgency: older.deployUrgency } : {}),
  };
}

export function buildMergedBaseActivity(tokens: TrendingToken[]): TrendingToken[] {
  const byAddress = new Map<string, TrendingToken>();
  for (const token of tokens) {
    const current = byAddress.get(token.address);
    byAddress.set(token.address, mergeBaseToken(current, token));
  }
  return sortBaseActivity(Array.from(byAddress.values()));
}
