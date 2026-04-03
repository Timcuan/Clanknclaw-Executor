import { describe, it, expect } from 'vitest'
import { buildSystemPrompt } from './prompt.js'

describe('buildSystemPrompt', () => {
  it('includes role name in prompt', async () => {
    const prompt = await buildSystemPrompt('SCREENER', { balance: '0.5', deployedCount: 2, lessons: [] })
    expect(prompt).toContain('SCREENER')
  })

  it('includes ETH balance in prompt', async () => {
    const prompt = await buildSystemPrompt('MANAGER', { balance: '0.123', deployedCount: 0, lessons: [] })
    expect(prompt).toContain('0.123')
  })

  it('includes lesson content when lessons provided', async () => {
    const lesson = {
      id: 'x',
      outcome: 'profitable' as const,
      content: 'Unique lesson text here',
      role: 'SCREENER' as const,
      pinned: false,
      createdAt: 0,
      confidence: 0.8,
    }
    const prompt = await buildSystemPrompt('SCREENER', {
      balance: '0.5',
      deployedCount: 0,
      lessons: [lesson],
    })
    expect(prompt).toContain('Unique lesson text here')
  })
})
