import { createLogger } from "../../logger.js";
import { sourceHealth } from "../../source-health.js";
import { trackedWallets } from "../../tracked-wallets.js";
import type { TrendingToken } from "../../types.js";
import {
  hasSmartWalletEvidence,
  hasSupportedFactoryTag,
  hasVolumeBurst,
  isExplicitXTagged,
} from "./lanes.js";
import { buildMergedBaseActivity } from "./merge.js";
import { fetchBaseSourceBatch } from "./sources.js";
import type { BaseActivityLanes } from "./types.js";

const log = createLogger("base-ecosystem");

export async function fetchBaseActivityLanes(options?: {
  consumeSocialSignals?: boolean;
}): Promise<BaseActivityLanes> {
  log.debug("Fetching Base chain activity lanes");
  try {
    sourceHealth.touch("base");
    const { onchainSignals, xSignals, bankrSignals, zoraSignals } =
      await fetchBaseSourceBatch(options);
    const wallets = await trackedWallets.listAll();
    const factoryPairs = [...bankrSignals, ...zoraSignals, ...onchainSignals].filter(
      hasSupportedFactoryTag,
    );
    const volumeBurst = [...xSignals, ...bankrSignals, ...zoraSignals, ...onchainSignals].filter(
      hasVolumeBurst,
    );
    const smartWalletIn = [...xSignals, ...bankrSignals, ...zoraSignals, ...onchainSignals].filter(
      (token) => hasSmartWalletEvidence(token, wallets),
    );
    const explicitXSignals = xSignals.filter(isExplicitXTagged);
    const merged = buildMergedBaseActivity([
      ...factoryPairs,
      ...volumeBurst,
      ...smartWalletIn,
      ...explicitXSignals,
    ]);

    sourceHealth.markSuccess("base");
    return {
      generatedAt: Date.now(),
      lanes: {
        factoryPairs,
        volumeBurst,
        smartWalletIn,
        xTagged: explicitXSignals,
      },
      merged,
    };
  } catch (err) {
    sourceHealth.markFailure("base", err instanceof Error ? err.message : "fetch failure");
    throw err;
  }
}

export async function fetchBaseActivity(options?: {
  consumeSocialSignals?: boolean;
}): Promise<TrendingToken[]> {
  try {
    const payload = await fetchBaseActivityLanes(options);
    return payload.merged;
  } catch (err) {
    sourceHealth.markFailure("base", err instanceof Error ? err.message : "fetch failure");
    throw err;
  }
}
