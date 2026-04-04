import { type Address, parseAbiItem } from "viem";
import { createLogger } from "../../logger.js";
import type { TrendingToken } from "../../types.js";
import { getPublicClient } from "../../wallet.js";

const log = createLogger("factory-monitor");

const CLANKER_FACTORY_V4 = "0xE85A59c628F7d27878ACeB4bf3b35733630083a9" as Address;

const TOKEN_CREATED_EVENT = parseAbiItem(
  "event TokenCreated(address token, address pool, uint256 fid, string name, string symbol, string image, string description)",
);

/**
 * Fetch recent token deployments directly from the Clanker factory on-chain
 */
export async function fetchOnchainFactorySignals(lookbackBlocks = 10n): Promise<TrendingToken[]> {
  const client = getPublicClient();

  try {
    const currentBlock = await client.getBlockNumber();
    const fromBlock = currentBlock - lookbackBlocks;

    log.debug({ fromBlock, currentBlock }, "Fetching Clanker factory logs");

    const logs = await client.getLogs({
      address: CLANKER_FACTORY_V4,
      event: TOKEN_CREATED_EVENT,
      fromBlock,
      toBlock: currentBlock,
    });

    const signals: TrendingToken[] = [];

    for (const logItem of logs) {
      const { args } = logItem;
      if (!args?.token || !args?.symbol) continue;

      signals.push({
        chain: "base",
        address: args.token,
        symbol: args.symbol,
        name: args.name || args.symbol,
        description: args.description || undefined,
        imageUrl: args.image || undefined,
        // Metrics are unknown at launch, but we set synthetic momentum to prioritize
        volume1h: 10000,
        swaps1h: 10,
        holderCount: 0,
        marketCap: 0,
        priceChange1h: 0,
        source: "base",
        isExplicitDeploySignal: true,
        signalTimestamp: Date.now(), // Approximate as block timestamp fetch is expensive per log
        themeTags: ["clanker", "base_native", "onchain_factory"],
      });
    }

    log.info({ count: signals.length }, "Fetched on-chain factory signals");
    return signals;
  } catch (err) {
    log.error({ err }, "Failed to fetch on-chain factory logs");
    return [];
  }
}
