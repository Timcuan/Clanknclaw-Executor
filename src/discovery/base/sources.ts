import { fetchFarcasterDeploySignals } from "../../tools/farcaster.js";
import { fetchGmgnTrending, fetchZoraBaseActivity } from "../../tools/screening.js";
import { fetchTwitterDeploySignals, peekTwitterDeploySignals } from "../../tools/twitter.js";
import type { TrendingToken } from "../../types.js";
import { fetchOnchainFactorySignals } from "./factory-monitor.js";

export interface BaseSourceBatch {
  onchainSignals: TrendingToken[];
  xSignals: TrendingToken[];
  bankrSignals: TrendingToken[];
  zoraSignals: TrendingToken[];
}

export async function fetchBaseSourceBatch(options?: {
  consumeSocialSignals?: boolean;
}): Promise<BaseSourceBatch> {
  const [gmgnBase, twitterSignals, farcasterSignals, zoraSignals, factorySignals] =
    await Promise.all([
      fetchGmgnTrending("base", "1h"),
      options?.consumeSocialSignals === false
        ? peekTwitterDeploySignals()
        : fetchTwitterDeploySignals(),
      fetchFarcasterDeploySignals(),
      fetchZoraBaseActivity(),
      fetchOnchainFactorySignals(),
    ]);

  const socialSignals = [...twitterSignals, ...farcasterSignals];

  // Split unified social signals for the existing lane pipeline
  const bankrSignals = socialSignals.filter((t) => t.themeTags?.includes("x_tag_bankr"));
  const xSignals = socialSignals.filter((t) => !t.themeTags?.includes("x_tag_bankr"));

  return {
    onchainSignals: [...gmgnBase, ...factorySignals],
    xSignals,
    bankrSignals,
    zoraSignals,
  };
}
