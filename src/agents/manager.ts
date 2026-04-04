import { runAgent } from '../agent.js'
import { getConfig } from '../config.js'
import { createLogger } from '../logger.js'
import { state } from '../state.js'

const log = createLogger('manager-agent')

const MANAGER_PROMPT = `
You are running a manager cycle. Your job:
1. **Gather Intel**: Call 'batch_get_active_metadata' (status: active) to get performance and pending rewards for all tokens.
2. **Context**: Call 'get_market_intelligence' so your decisions reflect the current meta and priority narratives.
3. **Assess Each Deployment**:
   a. **Revenue (Alpha Priority)**: Check 'pendingRewardsETH'.
      - For regular tokens: Claim if > 0.001 ETH.
      - **CRITICAL**: For 'twitter_frontrun' or 'farcaster_frontrun' tokens, claim if > 0.0005 ETH to maintain high on-chain activity and "Alpha" status.
   b. **Fidelity Audit (Frontrun Efficiency)**: 
      - Compare our deployment's volume against the original trigger.
      - Check if a "Rival Bot" (e.g. Clanker official) also deployed the same ticker. If they did and are beating us, record a lesson on why (metadata gap? timing?).
   c. **Risk Management**:
      - Calculate ROI. If balance exists and ROI <= -stopLossPercent, sell.
      - If ROI >= takeProfitPercent, sell.
   d. **Pruning**:
      - If volume24h < 100 for 2+ days, sell any remaining balance and update status to 'dead'.
4. **Learn**: Record at most 1-2 overall lessons about meta patterns or frontrun successes.
5. **Report**: Summarize total fees claimed, rival bot comparisons, and active vs. dead state.

Revenue first: Claim rewards aggressively for frontruns to show "Skin in the Game" and attract more traders.
Efficiency second: Use the batch tool to minimize steps.

`.trim()

export async function runManagerCycle(): Promise<string> {
  log.info('Starting manager cycle')

  // Early exit — skip full LLM call when nothing to manage
  const activeTokens = await state.listTokens('active')
  if (activeTokens.length === 0) {
    log.info('Manager skipping — no active tokens')
    return 'Manager skipped: no active tokens'
  }

  const config = await getConfig()

  try {
    const result = await runAgent({
      role: 'MANAGER',
      userMessage: MANAGER_PROMPT,
      model: config.llm.managerModel,
    })
    log.info({ result }, 'Manager cycle complete')
    return result
  } catch (err) {
    log.error({ err }, 'Manager cycle failed')
    throw err
  }
}
