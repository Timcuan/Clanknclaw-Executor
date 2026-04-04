import { describe, expect, it, vi, beforeEach } from 'vitest'
import { runScreenerCycle } from './agents/screener.js'

// --- Mocking Infrastructure ---

const { mockOurWallet, mockCreateCompletion, mockClankerDeploy } = vi.hoisted(() => ({
  mockOurWallet: '0x9999999999999999999999999999999999999999',
  mockCreateCompletion: vi.fn(),
  mockClankerDeploy: vi.fn()
}))

vi.mock('./wallet.js', () => ({
  getEthBalance: vi.fn().mockResolvedValue('10.5'),
  getSignerWallet: vi.fn(() => '0x1234567890123456789012345678901234567890'),
  getCanonicalOurWallet: vi.fn(() => '0x9999999999999999999999999999999999999999'),
  getWalletClient: vi.fn(() => ({})),
  getPublicClient: vi.fn(() => ({})),
  getWalletBalanceSummary: vi.fn().mockResolvedValue({ eth: '10.5', usd: '35000' }),
}))

// Mock OpenAI
vi.mock('openai', () => {
  return {
    default: class {
      chat = {
        completions: {
          create: mockCreateCompletion,
        },
      }
    }
  }
})

// Mock Clanker SDK
vi.mock('clanker-sdk/v4', () => {
  return {
    Clanker: class {
      deploy = mockClankerDeploy
      availableRewards = vi.fn().mockResolvedValue(0n)
      claimRewards = vi.fn().mockResolvedValue({ txHash: '0xclaim' })
    }
  }
})

// Mock State
const mockAddToken = vi.fn()
const mockListTokens = vi.fn().mockResolvedValue([])
vi.mock('./state.js', () => ({
  state: {
    addToken: (token: unknown) => mockAddToken(token),
    listTokens: (status?: string) => mockListTokens(status),
    isDeployedRecently: vi.fn().mockResolvedValue({ blocked: false }),
    isDeployed: vi.fn().mockResolvedValue(false),
    updateToken: vi.fn().mockResolvedValue(undefined),
  }
}))

// Mock Discovery Sources
const mockFetchBaseActivityLanes = vi.fn()
const mockFetchBaseActivity = vi.fn()
vi.mock('./discovery/base/ecosystem.js', () => ({
  fetchBaseActivityLanes: () => mockFetchBaseActivityLanes(),
  fetchBaseActivity: () => mockFetchBaseActivity(),
}))

// Mock Source Health
const mockGetSourceHealth = vi.fn()
vi.mock('./source-health.js', () => ({
  sourceHealth: {
    touch: vi.fn(),
    markSuccess: vi.fn(),
    markFailure: vi.fn(),
    getHealthScore: vi.fn().mockReturnValue(1.0),
  },
  getSourceHealth: () => mockGetSourceHealth(),
}))

// Mock Pinata/Fetch
vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
  ok: true,
  status: 200,
  json: async () => ({ IpfsHash: 'QmTest' }),
  arrayBuffer: async () => new ArrayBuffer(8),
}))

// Mock Telegram to avoid noise
vi.mock('./telegram.js', () => ({
  sendDeployNotification: vi.fn().mockResolvedValue(undefined),
  sendMessage: vi.fn().mockResolvedValue(undefined),
  sendThrottledMessage: vi.fn().mockResolvedValue(undefined),
}))

describe('E2E Audit: Signal to Deploy Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env['PINATA_JWT'] = 'test-jwt'
    mockListTokens.mockResolvedValue([])
    mockGetSourceHealth.mockReturnValue({
        gmgn: { status: 'healthy', lastUpdate: Date.now() },
        base: { status: 'healthy', lastUpdate: Date.now() },
        twitter: { status: 'healthy', lastUpdate: Date.now() },
        farcaster: { status: 'healthy', lastUpdate: Date.now() },
    })
    mockFetchBaseActivityLanes.mockResolvedValue({
      generatedAt: Date.now(),
      lanes: {
        factoryPairs: [],
        volumeBurst: [],
        smartWalletIn: [],
        xTagged: [],
      },
      merged: [
        {
          symbol: 'TEST',
          name: 'Test Token',
          address: '0xsource',
          chain: 'solana',
          volume1h: 5000,
          swaps1h: 20,
          source: 'gmgn',
          signalScore: 90,
          signalTier: 'Alpha',
        }
      ],
    })
    mockFetchBaseActivity.mockImplementation(async () => {
       const lanes = await mockFetchBaseActivityLanes()
       return lanes.merged
    })
  })

  it('autonomous screener cycle discovers a signal and deploys a token with correct reward config', async () => {
    // 1. Setup LLM Response to call fetch_trending_tokens then deploy_token (skipping fetch_trending_tokens to save steps)
    mockCreateCompletion
      .mockResolvedValueOnce({
        choices: [{
          message: {
            role: 'assistant',
            tool_calls: [{
              id: 'call_2',
              type: 'function',
              function: {
                name: 'deploy_token',
                arguments: JSON.stringify({
                  name: 'Test Token',
                  symbol: 'TEST',
                  description: 'High volume trend from Solana',
                  imageUrl: 'https://token-assets.xyz/image.png',
                  trackedWalletAddress: '0x1111111111111111111111111111111111111111',
                  trackedWalletLabel: 'Alpha Whale',
                  sourceTokenAddress: '0xsource',
                  sourceTokenSymbol: 'TEST',
                  sourceChain: 'solana',
                  triggerSignal: 'gmgn_volume_spike'
                })
              }
            }]
          }
        }]
      })
      .mockResolvedValueOnce({
        choices: [{
          message: {
            role: 'assistant',
            content: 'Successfully deployed TEST token on Base.'
          }
        }]
      })

    // 2. Setup Clanker response
    mockClankerDeploy.mockResolvedValue({
      txHash: '0xhash',
      waitForTransaction: async () => ({ address: '0xdeployed' })
    })

    // 3. Run the screener cycle
    const result = await runScreenerCycle()

    // 4. Assertions
    expect(result).toContain('Successfully deployed TEST token')
    
    // Check Clanker parameters - CRITICAL AUDIT POINT
    expect(mockClankerDeploy).toHaveBeenCalled()
    const deployCall = mockClankerDeploy.mock.calls[0]
    if (!deployCall) throw new Error('Expected deploy call')
    const deployParams = deployCall[0] as any // Clanker SDK doesn't export internal param type easily
    
    // Verify rewards config follows safety rules
    expect(deployParams.rewards.recipients).toHaveLength(1)
    expect(deployParams.rewards.recipients[0].admin).toBe(mockOurWallet)
    expect(deployParams.rewards.recipients[0].recipient).toBe(mockOurWallet) // default
    
    // Verify state persistence
    expect(mockAddToken).toHaveBeenCalledWith(expect.objectContaining({
      address: '0xdeployed',
      symbol: 'TEST',
      status: 'active'
    }))
  })

  it('screener cycle exits silently if no signals are found', async () => {
    // 1. Mock empty discovery and failed sources
    mockFetchBaseActivityLanes.mockResolvedValueOnce({ 
      generatedAt: Date.now(),
      lanes: { factoryPairs: [], volumeBurst: [], smartWalletIn: [], xTagged: [] },
      merged: [] 
    })
    mockGetSourceHealth.mockReturnValue({
        gmgn: { status: 'failed', lastUpdate: Date.now() },
        base: { status: 'healthy', lastUpdate: Date.now() },
        twitter: { status: 'failed', lastUpdate: Date.now() },
        farcaster: { status: 'failed', lastUpdate: Date.now() },
    })

    // 2. Run cycle
    const result = await runScreenerCycle()

    // 3. Assertions
    expect(result).toBe('Skipped screener cycle: no actionable signals')
    expect(mockCreateCompletion).not.toHaveBeenCalled()
  })
})
