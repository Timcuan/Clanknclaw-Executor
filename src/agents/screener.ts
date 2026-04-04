import { runAgent } from '../agent.js'
import { getConfig } from '../config.js'
import { createLogger } from '../logger.js'
import { getSourceHealth } from '../source-health.js'
import { fetchBaseActivityLanes } from '../discovery/base/ecosystem.js'

const log = createLogger('screener-agent')

const SCREENER_PROMPT = `
You are running a screener cycle. Your mission: find "Sniper Bait" opportunities.

REQUIRED SEQUENCE (2 tools max before deciding):
1. get_base_flow — lane-aware Base payload (factories, whaleCount, smartWalletIn)
2. fetch_trending_tokens — cross-chain shortlist, ranked by signalScore/tier

DEPLOY DECISION:
- Priority 1: Smart Wallet Clusters (whaleCount > 1) → deploy immediately.
- Priority 2: X Frontruns (bankrbot/xTag) → deploy immediately.
- Priority 3: High-fidelity replicas of SOL/BSC trends (High SignalTier).

Metadata Quality: You MUST ensure name, symbol, and description are perfect to attract snipers.
Revenue: 10% LP fees. Every deploy is a passive income stream.

- Complete JSON in one call. All required fields.
- imageUrl: use the imageUrl from candidate data if present. If not, OMIT it — executor resolves from Dexscreener automatically. NEVER search Twitter or guess an image URL from an unrelated source (e.g. Bitcoin/ETH logos). If image resolution fails, skip to next candidate.
- Twitter frontrun: sourceChain=base, sourceTokenAddress=tweet URL, triggerSignal=twitter_frontrun
- Cross-chain replication: sourceChain=solana or bsc
- Read get_base_flow as structured data, not prose. Use laneSummary, factories, xSignalSource, smartWalletIn, isNewPair, and hasVolumeBurst directly.

If NO actionable signals are found after checking tools, EXIT SILENTLY (do NOT call notify_telegram). Done.
`.trim()

export async function runScreenerCycle(): Promise<string> {
  log.info('Starting screener cycle')
  const config = await getConfig()

  try {
    const baseFlow = await fetchBaseActivityLanes()
    const sourceHealth = getSourceHealth()
    const hasCrossChainDiscoveryPath = (['gmgn'] as const).some((source) => {
      const status = sourceHealth[source].status
      return status === 'idle' || status === 'healthy' || status === 'degraded'
    })

    if (baseFlow.merged.length === 0 && !hasCrossChainDiscoveryPath) {
      log.info('Skipping screener cycle: no actionable signals')
      return 'Skipped screener cycle: no actionable signals'
    }

    const result = await runAgent({
      role: 'SCREENER',
      userMessage: SCREENER_PROMPT,
      model: config.llm.screenerModel,
    })
    log.info({ result }, 'Screener cycle complete')
    return result
  } catch (err) {
    log.error({ err }, 'Screener cycle failed')
    throw err
  }
}
