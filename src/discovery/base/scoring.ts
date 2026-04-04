import type { TrendingToken } from "../../types.js";

export const MAX_BASE_ACTIVITY_RESULTS = 14;

function getFreshnessBonus(token: TrendingToken): number {
  if (token.signalTimestamp === undefined) return 0;
  const ageMinutes = Math.max(0, (Date.now() - token.signalTimestamp) / 60_000);
  if (ageMinutes <= 3) return 42;
  if (ageMinutes <= 10) return 30;
  if (ageMinutes <= 20) return 20;
  if (ageMinutes <= 45) return 10;
  return 0;
}

export function getBaseBurstScore(token: TrendingToken): number {
  let score = 0;
  score += Math.min(token.volume1h / 120, 120);
  score += Math.min(token.swaps1h * 6, 150);
  score += getFreshnessBonus(token);

  const tags = new Set(token.themeTags ?? []);
  if (token.source === "base") score += 24;
  if (tags.has("bankrbot")) score += 56;
  if (tags.has("bankr")) score += 26;
  if (tags.has("zora")) score += 24;
  if (tags.has("creator_coin")) score += 10;
  if (tags.has("base_native")) score += 12;

  if (token.marketCap > 0 && token.marketCap < 15_000) score -= 10;
  if (token.holderCount > 0 && token.holderCount < 15) score -= 8;

  return Math.round(score);
}

export function sortBaseActivity(tokens: TrendingToken[]): TrendingToken[] {
  return [...tokens]
    .sort((a, b) => {
      const scoreDiff = getBaseBurstScore(b) - getBaseBurstScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      const freshnessDiff = (b.signalTimestamp ?? 0) - (a.signalTimestamp ?? 0);
      if (freshnessDiff !== 0) return freshnessDiff;
      return b.volume1h - a.volume1h;
    })
    .slice(0, MAX_BASE_ACTIVITY_RESULTS);
}
