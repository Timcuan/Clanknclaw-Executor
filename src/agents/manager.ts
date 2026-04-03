import { runAgent } from '../agent.js'
import { getConfig } from '../config.js'
import { createLogger } from '../logger.js'
import { state } from '../state.js'

const log = createLogger('manager-agent')

const MANAGER_PROMPT = `
You are running a manager cycle. Your job:

1. Call list_deployed_tokens (status: active) to get all active deployed tokens
2. Call get_market_intelligence before reviewing tokens, so your lessons reflect current meta, priorityFocus, avoidTags, and emerging narratives
3. For each active token:
   a. Call get_token_performance to get current volume/liquidity/txns
   b. Call get_pending_rewards — use pendingRewardsETH, and if it is > 0.001 call claim_rewards immediately
   c. Assess performance: is this token still alive? volume trending up or down?
   d. If volume24h < 100 for 2+ days, call update_token_status with status: dead
   e. Record a lesson ONLY if something notable happened: token died, fees claimed, surprising volume, or a clear meta signal. Skip lesson if nothing changed.
4. After all tokens: record at most 1 overall lesson about meta patterns (only if you observed something new and actionable)
5. Summarize: total fees claimed, tokens still active, tokens marked dead, lessons recorded

Revenue first: always check and claim rewards before doing anything else.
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
