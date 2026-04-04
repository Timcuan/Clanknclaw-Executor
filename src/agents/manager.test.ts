import { describe, it, expect, vi } from 'vitest'

vi.mock('../agent.js', () => ({
  runAgent: vi.fn().mockResolvedValue('Manager cycle complete. Claimed 0.002 ETH fees.'),
}))

vi.mock('../state.js', () => ({
  state: {
    listTokens: vi.fn().mockResolvedValue([{ address: '0x1234', status: 'active', symbol: 'TEST' }]),
  },
}))

describe('runManagerCycle', () => {
  it('calls runAgent with MANAGER role', async () => {
    const { runAgent } = await import('../agent.js')
    const { runManagerCycle } = await import('./manager.js')
    const result = await runManagerCycle()
    expect(runAgent).toHaveBeenCalledWith(expect.objectContaining({
      role: 'MANAGER',
      userMessage: expect.stringContaining('manager cycle'),
      model: 'google/gemini-flash-2.0-001',
    }))
    expect(result).toContain('Manager cycle complete')
  })

  it('skips runAgent when no active tokens', async () => {
    const { runAgent } = await import('../agent.js')
    const { state } = await import('../state.js')
    vi.mocked(runAgent).mockClear()
    vi.mocked(state.listTokens).mockResolvedValueOnce([])
    const { runManagerCycle } = await import('./manager.js')
    const result = await runManagerCycle()
    expect(runAgent).not.toHaveBeenCalled()
    expect(result).toContain('no active tokens')
  })
})
