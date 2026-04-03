import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeployedToken, Lesson } from './types.js'

const { mockGetRecent, mockListTokens } = vi.hoisted(() => ({
  mockGetRecent: vi.fn(),
  mockListTokens: vi.fn(),
}))

vi.mock('./lessons.js', () => ({
  lessons: {
    getRecent: mockGetRecent,
  },
}))

vi.mock('./state.js', () => ({
  state: {
    listTokens: mockListTokens,
  },
}))

function buildToken(overrides: Partial<DeployedToken>): DeployedToken {
  return {
    address: '0x1111111111111111111111111111111111111111',
    name: 'Base AI Meme',
    symbol: 'AIM',
    chainId: 8453,
    deployedAt: Date.now() - 60_000,
    txHash: '0xhash',
    tokenAdmin: '0x2222222222222222222222222222222222222222',
    trackedWalletLabel: 'alpha',
    sourceChain: 'base',
    sourceTokenAddress: 'src',
    sourceTokenSymbol: 'SRC',
    triggerSignal: 'twitter_ai_deploy',
    status: 'active',
    totalFeesClaimedETH: 0.5,
    lastChecked: Date.now(),
    volume24h: 20_000,
    snapshotHistory: [],
    ...overrides,
  }
}

function buildLesson(overrides: Partial<Lesson>): Lesson {
  return {
    id: 'lesson-1',
    outcome: 'profitable',
    content: 'AI meme deploys on Base kept strong fee flow after explicit deploy posts.',
    role: 'MANAGER',
    pinned: false,
    createdAt: Date.now(),
    confidence: 0.9,
    ...overrides,
  }
}

describe('buildMarketIntelligence', () => {
  beforeEach(() => {
    mockGetRecent.mockReset()
    mockListTokens.mockReset()
  })

  it('builds a ranked meta board with current focus and avoid tags', async () => {
    mockGetRecent.mockResolvedValue([
      buildLesson({ id: 'l1', outcome: 'profitable', content: 'AI meme deploys on Base kept winning and fees stayed strong.' }),
      buildLesson({ id: 'l2', outcome: 'dead', content: 'BSC deployer copies with low holders died fast and lost momentum.' }),
      buildLesson({ id: 'l3', outcome: 'pending', content: 'Stablecoin tooling narratives are rising from deploy chatter.' }),
    ])
    mockListTokens.mockResolvedValue([
      buildToken({ symbol: 'AIM', name: 'Base AI Meme', totalFeesClaimedETH: 0.8, status: 'active' }),
      buildToken({ symbol: 'AIB', name: 'AI Base Bot', totalFeesClaimedETH: 0.4, status: 'active', address: '0x3333333333333333333333333333333333333333' }),
      buildToken({ symbol: 'BSCX', name: 'BSC Copier', triggerSignal: 'bsc_whale', status: 'dead', totalFeesClaimedETH: 0, address: '0x4444444444444444444444444444444444444444' }),
    ])

    const { buildMarketIntelligence } = await import('./market-intelligence.js')
    const result = await buildMarketIntelligence()

    expect(result.currentMeta).toContain('ai')
    expect(result.currentMeta).toContain('base')
    expect(result.emergingMeta).toContain('stablecoin')
    expect(result.priorityFocus.length).toBeGreaterThan(0)
    expect(result.avoidTags).toContain('bsc')
    expect(result.metaBoard[0]).toEqual(
      expect.objectContaining({
        tag: 'ai',
        trend: expect.stringMatching(/hot|rising|cooling/),
      }),
    )
    expect(result.metaBoard[0]?.thesis).toContain('deploy')
  })

  it('infers next-wave hypotheses beyond simple meta tags', async () => {
    mockGetRecent.mockResolvedValue([
      buildLesson({ id: 'l1', outcome: 'profitable', content: 'CTO revivals with strong community takeover narratives and bot deploy chatter kept grinding higher.' }),
      buildLesson({ id: 'l2', outcome: 'profitable', content: 'AI infra tokens with utility narratives and builder CT support had durable follow-through.' }),
    ])
    mockListTokens.mockResolvedValue([
      buildToken({ symbol: 'CTO', name: 'Community Takeover', triggerSignal: 'cto_revival', totalFeesClaimedETH: 0.3 }),
      buildToken({ symbol: 'AINF', name: 'AI Infrastructure', triggerSignal: 'ai_infra', totalFeesClaimedETH: 0.6, address: '0x5555555555555555555555555555555555555555' }),
    ])

    const { buildMarketIntelligence } = await import('./market-intelligence.js')
    const result = await buildMarketIntelligence()

    expect(result.nextWaveHypotheses.join(' ')).toMatch(/cto|ai/i)
    expect(result.priorityFocus.join(' ')).toMatch(/narrative|community|deploy/i)
  })

  it('builds narrative memory outputs for current clusters and predicted ticker families', async () => {
    mockGetRecent.mockResolvedValue([
      buildLesson({ id: 'l1', outcome: 'profitable', content: 'Agent Grok style AI bot deploys on Base kept winning after Bankr posts. Tickers like GROK, AGENT and BOT kept clustering together.' }),
      buildLesson({ id: 'l2', outcome: 'profitable', content: 'Creator coin launches on Zora with AI agent and bot framing kept getting CT pickup.' }),
    ])
    mockListTokens.mockResolvedValue([
      buildToken({ symbol: 'GROK', name: 'Agent Grok', triggerSignal: 'bankrbot_ai_agent', totalFeesClaimedETH: 0.9 }),
      buildToken({ symbol: 'AIBOT', name: 'AI Bot', triggerSignal: 'bankrbot_ai_bot', totalFeesClaimedETH: 0.5, address: '0x8888888888888888888888888888888888888888' }),
    ])

    const { buildMarketIntelligence } = await import('./market-intelligence.js')
    const result = await buildMarketIntelligence()

    expect(result).toEqual(expect.objectContaining({
      narrativeClusters: expect.arrayContaining([
        expect.objectContaining({
          label: expect.stringMatching(/ai|agent|bot/i),
          symbolFamilies: expect.any(Array),
          nextLikelyTickers: expect.any(Array),
        }),
      ]),
      triggerPhrases: expect.any(Array),
    }))
  })

  it('produces operator confidence for daily operating posture', async () => {
    mockGetRecent.mockResolvedValue([
      buildLesson({ id: 'l1', outcome: 'profitable', content: 'AI meme deploys on Base kept working with strong CT pickup.' }),
      buildLesson({ id: 'l2', outcome: 'profitable', content: 'CTO revivals held well after explicit deploy posts.' }),
    ])
    mockListTokens.mockResolvedValue([
      buildToken({ symbol: 'AIM', name: 'Base AI Meme', totalFeesClaimedETH: 1.2, status: 'active' }),
      buildToken({ symbol: 'CTOX', name: 'CTO X', totalFeesClaimedETH: 0.4, status: 'active', address: '0x7777777777777777777777777777777777777777' }),
    ])

    const { buildMarketIntelligence } = await import('./market-intelligence.js')
    const result = await buildMarketIntelligence()

    expect(result.operatorConfidence).toEqual(
      expect.objectContaining({
        mode: expect.stringMatching(/aggressive|balanced|defensive/),
        score: expect.any(Number),
        rationale: expect.any(String),
      }),
    )
  })
})
