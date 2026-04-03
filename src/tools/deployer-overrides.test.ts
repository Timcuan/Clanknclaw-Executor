import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockAvailableRewards,
  mockClaimRewards,
  mockGetConfig,
} = vi.hoisted(() => ({
  mockAvailableRewards: vi.fn().mockResolvedValue(123n),
  mockClaimRewards: vi.fn().mockResolvedValue({ error: null, txHash: '0xclaim' }),
  mockGetConfig: vi.fn(),
}))

vi.mock('../wallet.js', () => ({
  getOurWallet: vi.fn().mockReturnValue('0x9999999999999999999999999999999999999999'),
  getCanonicalOurWallet: vi.fn().mockReturnValue('0x9999999999999999999999999999999999999999'),
  getWalletClient: vi.fn().mockReturnValue({}),
  getPublicClient: vi.fn().mockReturnValue({}),
  getEthUsdPrice: vi.fn().mockResolvedValue(3500),
}))

vi.mock('../config.js', () => ({
  getConfig: mockGetConfig,
}))

vi.mock('clanker-sdk/v4', () => {
  class MockClanker {
    availableRewards = mockAvailableRewards
    claimRewards = mockClaimRewards
  }

  return { Clanker: MockClanker }
})

describe('deployer wallet overrides', () => {
  beforeEach(() => {
    process.env['OUR_WALLET'] = '0x9999999999999999999999999999999999999999'
    mockAvailableRewards.mockClear()
    mockClaimRewards.mockClear()
    mockGetConfig.mockResolvedValue({
      deployment: {
        vanityAddress: false,
        fees: {
          type: 'static',
          clankerFeePercent: 10,
          pairedFeePercent: 10,
        },
      },
      walletOverrides: {
        signerPrivateKey: undefined,
        tokenAdmin: '0x1111111111111111111111111111111111111111',
        feeRecipient: '0x2222222222222222222222222222222222222222',
      },
      operations: {
        quietHoursEnabled: false,
        quietHoursStart: '23:00',
        quietHoursEnd: '07:00',
        morningBriefingEnabled: true,
        morningBriefingTime: '07:30',
      },
    })
  })

  it('buildDeployConfig keeps reward admin as OUR_WALLET while using custom tokenAdmin and feeRecipient', async () => {
    const { buildDeployConfig } = await import('./deployer.js')

    const config = await buildDeployConfig({
      name: 'HypeToken',
      symbol: 'HYPE',
      metadataUri: 'ipfs://meta',
      imageUri: 'ipfs://img',
    })

    expect(config.tokenAdmin).toBe('0x1111111111111111111111111111111111111111')
    expect(config.fees.type).toBe('static')
    if (config.fees.type !== 'static') {
      throw new Error('expected static fee config')
    }
    expect(config.fees.clankerFee).toBe(1000)
    expect(config.fees.pairedFee).toBe(1000)
    expect(config.rewards.recipients.every((recipient) => recipient.admin === '0x9999999999999999999999999999999999999999')).toBe(true)
    expect(config.rewards.recipients.some((recipient) => recipient.recipient === '0x9999999999999999999999999999999999999999')).toBe(true)
    expect(config.rewards.recipients.some((recipient) => recipient.recipient === '0x2222222222222222222222222222222222222222')).toBe(true)
    expect(config.rewards.recipients.reduce((sum, recipient) => sum + recipient.bps, 0)).toBe(10000)
  })

  it('buildDeployConfig maps dynamic fee percentages into clanker dynamic fee fields', async () => {
    mockGetConfig.mockResolvedValueOnce({
      deployment: {
        vanityAddress: false,
        fees: {
          type: 'dynamic',
          minFeePercent: 1,
          maxFeePercent: 10,
        },
      },
      walletOverrides: {
        signerPrivateKey: undefined,
        tokenAdmin: '0x1111111111111111111111111111111111111111',
        feeRecipient: '0x2222222222222222222222222222222222222222',
      },
      operations: {
        quietHoursEnabled: false,
        quietHoursStart: '23:00',
        quietHoursEnd: '07:00',
        morningBriefingEnabled: true,
        morningBriefingTime: '07:30',
      },
    })

    const { buildDeployConfig } = await import('./deployer.js')
    const config = await buildDeployConfig({
      name: 'DynToken',
      symbol: 'DYN',
      metadataUri: 'ipfs://meta',
      imageUri: 'ipfs://img',
    })

    expect(config.fees.type).toBe('dynamic')
    if (config.fees.type !== 'dynamic') {
      throw new Error('expected dynamic fee config')
    }
    expect(config.fees.baseFee).toBe(100)
    expect(config.fees.maxFee).toBe(1000)
  })

  it('getTokenRewards checks the configured feeRecipient when overridden', async () => {
    const { getTokenRewards } = await import('./deployer.js')
    await getTokenRewards('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')

    expect(mockAvailableRewards).toHaveBeenCalledWith({
      token: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      rewardRecipient: '0x2222222222222222222222222222222222222222',
    })
  })
})
