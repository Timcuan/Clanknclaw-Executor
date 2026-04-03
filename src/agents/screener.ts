import { runAgent } from '../agent.js'
import { getConfig } from '../config.js'
import { createLogger } from '../logger.js'
import { getSourceHealth } from '../source-health.js'
import { fetchBaseActivityLanes } from '../discovery/base/ecosystem.js'

const log = createLogger('screener-agent')

const SCREENER_PROMPT = `
You are running a screener cycle. Be fast and decisive — deploy when there is signal. Missed cycles = missed fees.

REQUIRED SEQUENCE (3 tools max before deciding):
1. get_base_flow — lane-aware Base payload with candidates, factories, and laneSummary
2. fetch_trending_tokens — cross-chain shortlist, already ranked with signalTier/deployUrgency/isExplicitDeploySignal
3. get_market_intelligence — get operatorConfidence mode and avoidTags

DEPLOY DECISION (after those 3 calls):
- Any Base candidate with xSignalSource set OR laneSummary.xTagged > 0 → deploy immediately. These are the highest priority. Use sourceChain: base, triggerSignal: twitter_frontrun.
- Any Base candidate with smartWalletIn=true or laneSummary.smartWalletIn > 0 counts as strong confirmation.
- Prefer Base candidates that stack lanes: isNewPair + hasVolumeBurst + smartWalletIn.
- signalTier=high OR deployUrgency=immediate OR review → deploy
- operatorConfidence.mode = balanced or aggressive → lower bar, deploy medium signals
- Only skip if ALL candidates have deployUrgency=skip AND no explicit Twitter signal

BEFORE deploying (2 more tools):
- check_deploy_history for top pick only (skip if deployed in last 6h on same chain)
- select_tracked_wallet with candidate's themeTags. If null → use OUR_WALLET + "operator" label

deploy_token rules:
- Complete JSON in one call. All required fields.
- imageUrl: use the imageUrl from candidate data if present. If not, OMIT it — executor resolves from Dexscreener automatically. NEVER search Twitter or guess an image URL from an unrelated source (e.g. Bitcoin/ETH logos). If image resolution fails, skip to next candidate.
- Twitter frontrun: sourceChain=base, sourceTokenAddress=tweet URL, triggerSignal=twitter_frontrun
- Cross-chain replication: sourceChain=solana or bsc
- Read get_base_flow as structured data, not prose. Use laneSummary, factories, xSignalSource, smartWalletIn, isNewPair, and hasVolumeBurst directly.

After deploy OR high-signal skip: send notify_telegram with one short summary.
If NO actionable signals are found after checking tools, EXIT SILENTLY (do NOT call notify_telegram). Done.
`.trim()

export async function runScreenerCycle(): Promise<string> {
  log.info('Starting screener cycle')
  const config = await getConfig()

  try {
    const baseFlow = await fetchBaseActivityLanes({ consumeSocialSignals: false })
    const sourceHealth = getSourceHealth()
    const hasCrossChainDiscoveryPath = (['gmgn', 'dexscreener', 'geckoterminal'] as const).some((source) => {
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
