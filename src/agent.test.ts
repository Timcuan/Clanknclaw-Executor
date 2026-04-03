import { describe, it, expect, vi } from 'vitest'

const { mockCreate } = vi.hoisted(() => {
  const mockCreate = vi
    .fn()
    .mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call_1',
                type: 'function',
                function: { name: 'get_wallet_balance', arguments: '{}' },
              },
            ],
          },
        },
      ],
    })
    .mockResolvedValueOnce({
      choices: [
        { message: { role: 'assistant', content: 'Balance is 0.5 ETH', tool_calls: undefined } },
      ],
    })
  return { mockCreate }
})

vi.mock('openai', () => {
  class MockOpenAI {
    chat = { completions: { create: mockCreate } }
  }
  return { default: MockOpenAI }
})

vi.mock('./tools/executor.js', () => ({
  executeTool: vi.fn().mockResolvedValue({ balanceETH: '0.5' }),
}))

vi.mock('./wallet.js', () => ({
  getOurWallet: vi.fn().mockReturnValue('0x1234567890123456789012345678901234567890'),
  getCanonicalOurWallet: vi.fn().mockReturnValue('0x1234567890123456789012345678901234567890'),
  getSignerWallet: vi.fn().mockReturnValue('0xabcdefabcdefabcdefabcdefabcdefabcdefabcd'),
  getEthBalance: vi.fn().mockResolvedValue('1.0'),
}))

vi.mock('./state.js', () => ({
  state: {
    listTokens: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('./lessons.js', () => ({
  lessons: {
    buildPromptContext: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('./prompt.js', () => ({
  buildSystemPrompt: vi.fn().mockResolvedValue('You are a helpful agent.'),
}))

vi.mock('./config.js', () => ({
  getConfig: vi.fn().mockResolvedValue({
    llm: {
      screenerModel: 'openai/gpt-4o',
      managerModel: 'openai/gpt-4o',
      analysisModel: 'openai/gpt-4o',
      temperature: 0.2,
      screenerMaxTokens: 700,
      managerMaxTokens: 450,
      analysisMaxTokens: 500,
    },
  }),
}))

describe('runAgent', () => {
  it('completes ReAct loop and returns final text', async () => {
    process.env['OPENROUTER_API_KEY'] = 'test-key'
    const { runAgent } = await import('./agent.js')
    const result = await runAgent({ role: 'GENERAL', userMessage: 'What is my balance?' })
    expect(result).toBe('Balance is 0.5 ETH')
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      max_tokens: 500,
      temperature: 0.2,
      tools: expect.arrayContaining([
        expect.objectContaining({ function: expect.objectContaining({ name: 'fetch_trending_tokens' }) }),
        expect.objectContaining({ function: expect.objectContaining({ name: 'deploy_token' }) }),
        expect.objectContaining({ function: expect.objectContaining({ name: 'get_copycat_candidates' }) }),
      ]),
    }))
  })

  it('does not execute a tool when the model emits malformed JSON arguments', async () => {
    process.env['OPENROUTER_API_KEY'] = 'test-key'
    const { executeTool } = await import('./tools/executor.js')
    vi.mocked(executeTool).mockClear()
    mockCreate.mockReset()
    mockCreate
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [
                {
                  id: 'call_bad',
                  type: 'function',
                  function: { name: 'notify_telegram', arguments: '{' },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          { message: { role: 'assistant', content: 'Skipping broken tool call', tool_calls: undefined } },
        ],
      })

    const { runAgent } = await import('./agent.js')
    const result = await runAgent({ role: 'GENERAL', userMessage: 'Ping' })

    expect(executeTool).not.toHaveBeenCalled()
    expect(result).toBe('Skipping broken tool call')
  })

  it('does not expose config or env mutation tools to MANAGER loops', async () => {
    process.env['OPENROUTER_API_KEY'] = 'test-key'
    mockCreate.mockClear()
    mockCreate
      .mockResolvedValueOnce({
        choices: [
          { message: { role: 'assistant', content: 'manager done', tool_calls: undefined } },
        ],
      })

    const { runAgent } = await import('./agent.js')
    await runAgent({ role: 'MANAGER', userMessage: 'Run manager cycle' })

    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      tools: expect.not.arrayContaining([
        expect.objectContaining({ function: expect.objectContaining({ name: 'set_env' }) }),
        expect.objectContaining({ function: expect.objectContaining({ name: 'set_config' }) }),
        expect.objectContaining({ function: expect.objectContaining({ name: 'set_wallet_config' }) }),
        expect.objectContaining({ function: expect.objectContaining({ name: 'set_deploy_preferences' }) }),
      ]),
    }))
  })
})
