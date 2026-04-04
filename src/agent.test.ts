import { describe, test, expect, vi } from 'vitest'

vi.mock('./wallet.js', () => ({
  getEthBalance: vi.fn().mockResolvedValue('1.0'),
  getSignerWallet: vi.fn().mockReturnValue('0x1234'),
  getCanonicalOurWallet: vi.fn().mockReturnValue('0x1234'),
}))

vi.mock('./tools/executor.js', () => ({
  executeTool: vi.fn().mockResolvedValue({}),
}))

vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(() => ({})),
}))

import { ToolCallTracker } from './agent.js'

describe('ToolCallTracker', () => {
  test('allows tool calls within per-tool limit', () => {
    const tracker = new ToolCallTracker()
    tracker.record('search_twitter')
    tracker.record('search_twitter')
    const result = tracker.check('search_twitter', 'SCREENER')
    expect(result.allowed).toBe(true)
  })

  test('blocks tool calls over per-tool limit', () => {
    const tracker = new ToolCallTracker()
    for (let i = 0; i < 3; i++) tracker.record('search_twitter')
    const result = tracker.check('search_twitter', 'SCREENER')
    expect(result.allowed).toBe(false)
    expect(result.message).toContain('search_twitter')
  })

  test('blocks when total budget exceeded', () => {
    const tracker = new ToolCallTracker()
    for (let i = 0; i < 15; i++) tracker.record('get_token_data')
    const result = tracker.check('some_tool', 'MANAGER')
    expect(result.allowed).toBe(false)
    expect(result.message).toContain('budget')
  })

  test('does not block unknown tools on per-tool limit but blocks on total budget', () => {
    const tracker = new ToolCallTracker()
    for (let i = 0; i < 100; i++) tracker.record('get_wallet_balance')
    const result = tracker.check('get_wallet_balance', 'GENERAL') // GENERAL budget = 25
    expect(result.allowed).toBe(false)
  })
})
