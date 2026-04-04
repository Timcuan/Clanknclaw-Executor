import type { TrendingToken } from "../../types.js";

export interface BaseActivityLanes {
  generatedAt: number;
  lanes: {
    factoryPairs: TrendingToken[];
    volumeBurst: TrendingToken[];
    smartWalletIn: TrendingToken[];
    xTagged: TrendingToken[];
  };
  merged: TrendingToken[];
}
