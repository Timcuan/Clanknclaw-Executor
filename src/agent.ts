import OpenAI from 'openai'
import type { AgentRole, TrendingToken } from './types.js'
import { buildSystemPrompt } from './prompt.js'
import { executeTool } from './tools/executor.js'
import { SCREENER_TOOLS, MANAGER_TOOLS, GENERAL_TOOLS } from './tools/definitions.js'
import { lessons } from './lessons.js'
import { getEthBalance, getSignerWallet } from './wallet.js'
import { state } from './state.js'
import { createLogger } from './logger.js'
import { compactToolResult } from './tool-result-compact.js'
import { getCanonicalOurWallet } from './wallet.js'

const log = createLogger('agent')

// Screener only needs signal/notify tools — exclude config/balance/admin tools to prevent LLM wandering
const SCREENER_GENERAL = GENERAL_TOOLS.filter((t) =>
  ['notify_telegram', 'get_base_flow', 'get_source_health', 'get_market_intelligence'].includes(t.function.name),
)

const MANAGER_GENERAL = GENERAL_TOOLS.filter((t) =>
  ['get_wallet_balance', 'notify_telegram', 'get_source_health', 'get_market_intelligence', 'get_agent_control'].includes(t.function.name),
)

const ROLE_TOOLS = {
  SCREENER: [...SCREENER_TOOLS, ...SCREENER_GENERAL],
  MANAGER: [...MANAGER_TOOLS, ...MANAGER_GENERAL],
  GENERAL: [...SCREENER_TOOLS, ...GENERAL_TOOLS],
}

export class ToolCallTracker {
  private counts = new Map<string, number>()
  private total = 0

  private readonly perToolLimits: Record<string, number> = {
    search_twitter: 3,
    fetch_trending_tokens: 3,
    get_token_data: 5,
    get_copycat_candidates: 2,
    get_base_flow: 2,
  }

  private readonly totalBudgets: Record<string, number> = {
    SCREENER: 20,
    MANAGER: 15,
    GENERAL: 25,
  }

  check(toolName: string, role: string): { allowed: boolean; message?: string } {
    const count = this.counts.get(toolName) ?? 0
    const limit = this.perToolLimits[toolName]
    if (limit !== undefined && count >= limit) {
      return { allowed: false, message: `Tool ${toolName} limit reached for this run (${count}/${limit})` }
    }
    const budget = this.totalBudgets[role] ?? 25
    if (this.total >= budget) {
      return { allowed: false, message: `Total tool call budget reached for this run (${this.total}/${budget})` }
    }
    return { allowed: true }
  }

  record(toolName: string): void {
    this.counts.set(toolName, (this.counts.get(toolName) ?? 0) + 1)
    this.total++
  }
}

function getClient(): OpenAI {
  return new OpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey: process.env['OPENROUTER_API_KEY'] ?? '',
    defaultHeaders: { 'HTTP-Referer': 'https://github.com/executor', 'X-Title': 'Executor' },
  })
}

function isTrendingToken(obj: unknown): obj is TrendingToken {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'chain' in obj &&
    typeof (obj as Record<string, unknown>).chain === 'string' &&
    'symbol' in obj
  )
}

export async function runAgent(options: {
  role: AgentRole
  userMessage: string
  initialContext?: TrendingToken | null
  model?: string
}): Promise<string> {
  const { role, userMessage, initialContext, model } = options
  const config = await import('./config.js').then((m) => m.getConfig())
  const models: Record<AgentRole, string> = {
    SCREENER: config.llm.screenerModel,
    MANAGER: config.llm.managerModel,
    GENERAL: config.llm.analysisModel,
  }
  const maxTokensByRole: Record<AgentRole, number> = {
    SCREENER: config.llm.screenerMaxTokens ?? 700,
    MANAGER: config.llm.managerMaxTokens ?? 450,
    GENERAL: config.llm.analysisMaxTokens ?? 500,
  }
  const lessonWindowByRole: Record<AgentRole, number> = {
    SCREENER: 6,
    MANAGER: 8,
    GENERAL: 4,
  }
  const maxStepsByRole: Record<AgentRole, number> = {
    SCREENER: 14,
    MANAGER: 12,
    GENERAL: 14,
  }
  const temperature = config.llm.temperature ?? 0.2
  const selectedModel = model ?? models[role]

  const signerWallet = getSignerWallet()
  const [balance, deployedTokens, lessonContext] = await Promise.all([
    getEthBalance(signerWallet),
    state.listTokens(),
    lessons.buildPromptContext(role, lessonWindowByRole[role]),
  ])

  const systemPrompt = await buildSystemPrompt(role, {
    balance,
    deployedCount: deployedTokens.length,
    lessons: lessonContext,
    ourWallet: getCanonicalOurWallet(),
  })

  const tools = ROLE_TOOLS[role]
  const client = getClient()

  type OAIMessage = OpenAI.Chat.ChatCompletionMessageParam

  const messages: OAIMessage[] = [
    { role: 'system', content: systemPrompt },
  ]
  
  if (initialContext && isTrendingToken(initialContext)) {
    messages.push({
      role: 'system',
      content: `[SYSTEM HINT]: The user provided a Contract Address (CA). The backend has pre-fetched the data for accuracy and to save steps.
Data: ${initialContext.name} ($${initialContext.symbol}) on ${initialContext.chain.toUpperCase()}.
Volume 1h: $${Number(initialContext.volume1h || 0).toLocaleString()} | MC: $${Number(initialContext.marketCap || 0).toLocaleString()}
Description: ${initialContext.description ? initialContext.description.slice(0, 150) + '...' : 'n/a'}
Socials: ${JSON.stringify(initialContext.socialLinks)}
PLEASE PRESENT A PROPOSAL TO THE USER BASED ON THIS DATA.`,
    })
  }

  messages.push({ role: 'user', content: userMessage })

  const tracker = new ToolCallTracker()
  const MAX_STEPS = maxStepsByRole[role]
  for (let step = 0; step < MAX_STEPS; step++) {
    log.debug({ role, step, model: selectedModel }, 'Agent step')

    let response: OpenAI.Chat.ChatCompletion | undefined
    const retryCount = step < 2 ? 3 : 1
    let success = false
    for (let i = 0; i < retryCount; i++) {
      try {
        response = await client.chat.completions.create(
          {
            model: selectedModel,
            messages,
            tools: tools as OpenAI.Chat.ChatCompletionTool[],
            tool_choice: 'auto',
            temperature,
            max_tokens: maxTokensByRole[role],
          },
          { signal: AbortSignal.timeout(120_000) },
        )
        success = true
        break
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err)
        const isTransient =
          errMsg.includes('502') || errMsg.includes('503') || errMsg.includes('529') || errMsg.includes('429')
        if (isTransient && i < retryCount - 1) {
          log.warn({ step, attempt: i + 1, err: errMsg }, 'LLM error, retrying...')
          const delayMs = Math.min(1000 * 2 ** i, 30_000)
          await new Promise((r) => setTimeout(r, delayMs))
          continue
        }

        // If primary model failed and we have a fallback, try it once
        const fallbackModel = 'google/gemini-flash-2.0-001'
        if (selectedModel !== fallbackModel) {
          log.warn({ step, originalModel: selectedModel, fallbackModel }, 'Switching to fallback model')
          try {
            response = await client.chat.completions.create(
              {
                model: fallbackModel,
                messages,
                tools: tools as OpenAI.Chat.ChatCompletionTool[],
                tool_choice: 'auto',
                temperature,
                max_tokens: maxTokensByRole[role],
              },
              { signal: AbortSignal.timeout(120_000) },
            )
            success = true
            break
          } catch (fallbackErr) {
            log.error({ fallbackErr }, 'Fallback model also failed')
            throw err // Throw original error if fallback also fails
          }
        }
        throw err
      }
    }
    if (!success || !response) break

    const msg = response.choices[0]?.message
    if (!msg) break

    messages.push(msg as OAIMessage)

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      return msg.content ?? ''
    }

    for (const toolCall of msg.tool_calls) {
      if (!('function' in toolCall)) continue
      const toolName = toolCall.function.name
      let toolArgs: Record<string, unknown> | null
      try {
        toolArgs = JSON.parse(toolCall.function.arguments) as Record<string, unknown>
      } catch {
        toolArgs = null
        log.warn({ toolCall }, 'Failed to parse tool arguments')
      }

      if (toolArgs === null) {
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify({ error: 'Invalid tool arguments JSON. Retry with a complete valid JSON object.' }),
        })
        continue
      }

      const rateCheck = tracker.check(toolName, role)
      if (!rateCheck.allowed) {
        log.warn({ tool: toolName, message: rateCheck.message }, 'Tool call rate limited')
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify({ error: 'rate_limit', message: rateCheck.message }),
        })
        continue
      }
      tracker.record(toolName)

      log.info({ tool: toolName, args: toolArgs }, 'Tool call')

      let toolResult: unknown
      try {
        toolResult = await executeTool(toolName, toolArgs)
      } catch (err) {
        toolResult = { error: String(err) }
        log.error({ tool: toolName, err }, 'Tool execution failed')
      }
      const compactedToolResult = compactToolResult(toolName, toolResult)

      messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: JSON.stringify(compactedToolResult),
      })
    }
  }

  return `Agent reached max steps (${MAX_STEPS})`
}
