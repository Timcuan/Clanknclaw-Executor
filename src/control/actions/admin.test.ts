import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFile, rm, writeFile } from 'node:fs/promises'

const {
  mockGetAgentControlStatus,
  mockSetAgentControl,
  mockRefreshOperationalAutomation,
  mockGetConfig,
  mockSaveConfig,
  mockGetCanonicalOurWallet,
  mockGetSignerWallet,
} = vi.hoisted(() => ({
  mockGetAgentControlStatus: vi.fn(() => ({
    initialized: true,
    agents: {
      screener: { enabled: true, intervalMs: 300_000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
      manager: { enabled: false, intervalMs: 1_800_000, lastRunAt: null, nextRunAt: null, scheduledAction: null },
    },
  })),
  mockSetAgentControl: vi.fn().mockResolvedValue({ target: 'all', action: 'pause', appliedAt: 1 }),
  mockRefreshOperationalAutomation: vi.fn().mockResolvedValue(undefined),
  mockGetConfig: vi.fn(),
  mockSaveConfig: vi.fn().mockResolvedValue(undefined),
  mockGetCanonicalOurWallet: vi.fn(() => '0x9999999999999999999999999999999999999999'),
  mockGetSignerWallet: vi.fn(() => '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
}))

vi.mock('../../agent-control.js', () => ({
  getAgentControlStatus: mockGetAgentControlStatus,
  setAgentControl: mockSetAgentControl,
  refreshOperationalAutomation: mockRefreshOperationalAutomation,
}))

vi.mock('../../config.js', () => ({
  getConfig: mockGetConfig,
  saveConfig: mockSaveConfig,
}))

vi.mock('../../wallet.js', () => ({
  getCanonicalOurWallet: mockGetCanonicalOurWallet,
  getSignerWallet: mockGetSignerWallet,
}))

describe('admin control actions', () => {
  beforeEach(async () => {
    mockGetConfig.mockResolvedValue({
      walletOverrides: {},
      deployment: {
        fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 10 },
        minEthReserve: 0.05,
        defaultMarketCapEth: 10,
        vanityAddress: false,
      },
      operations: {
        quietHoursEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
        morningBriefingEnabled: true,
        morningBriefingTime: '07:00',
      },
      management: {},
      llm: {},
    })
    mockSaveConfig.mockClear()
    mockSetAgentControl.mockClear()
    mockRefreshOperationalAutomation.mockClear()
    await rm('.env', { force: true })
  })

  it('updates wallet overrides through a shared action', async () => {
    const { setWalletConfigAction } = await import('./admin.js')

    const result = await setWalletConfigAction({
      tokenAdmin: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      feeRecipient: '0xcccccccccccccccccccccccccccccccccccccccc',
    })

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'walletOverrides',
      expect.objectContaining({
        tokenAdmin: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        feeRecipient: '0xcccccccccccccccccccccccccccccccccccccccc',
      }),
    )
    expect(result).toEqual(
      expect.objectContaining({
        signerWallet: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        canonicalWallet: '0x9999999999999999999999999999999999999999',
      }),
    )
  })

  it('updates deploy preferences and refreshes operational automation when operations change', async () => {
    const { setDeployPreferencesAction } = await import('./admin.js')

    await setDeployPreferencesAction({
      quietHoursEnabled: true,
      quietHoursStart: '23:00',
      quietHoursEnd: '05:00',
      morningBriefingTime: '08:15',
      defaultMarketCap: 12.5,
    })

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'deployment',
      expect.objectContaining({
        defaultMarketCapEth: 12.5,
      }),
    )
    expect(mockSaveConfig).toHaveBeenCalledWith(
      'operations',
      expect.objectContaining({
        quietHoursEnabled: true,
        quietHoursStart: '23:00',
        quietHoursEnd: '05:00',
        morningBriefingTime: '08:15',
      }),
    )
    expect(mockRefreshOperationalAutomation).toHaveBeenCalledTimes(1)
  })

  it('resets only the deployer private key override when requested', async () => {
    mockGetConfig.mockResolvedValueOnce({
      walletOverrides: { signerPrivateKey: '0x' + '1'.repeat(64), tokenAdmin: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      deployment: {
        fees: { type: 'static', clankerFeePercent: 10, pairedFeePercent: 10 },
        minEthReserve: 0.05,
        defaultMarketCapEth: 10,
        vanityAddress: false,
      },
      operations: {
        quietHoursEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
        morningBriefingEnabled: true,
        morningBriefingTime: '07:00',
      },
      management: {},
      llm: {},
    })
    const { resetDeployerPrivateKeyAction } = await import('./admin.js')

    await resetDeployerPrivateKeyAction()

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'walletOverrides',
      expect.not.objectContaining({
        signerPrivateKey: expect.anything(),
      }),
    )
  })

  it('updates notification level through shared config action', async () => {
    const { setNotificationLevelAction } = await import('./admin.js')

    await setNotificationLevelAction('warning')

    expect(mockSaveConfig).toHaveBeenCalledWith(
      'operations',
      expect.objectContaining({
        notificationLevel: 'warning',
      }),
    )
  })

  it('routes agent control through a shared action', async () => {
    const { setAgentControlAction } = await import('./admin.js')

    await setAgentControlAction({
      target: 'manager',
      action: 'set_interval',
      intervalMinutes: 9,
    })

    expect(mockSetAgentControl).toHaveBeenCalledWith({
      target: 'manager',
      action: 'set_interval',
      intervalMinutes: 9,
    })
  })

  it('masks sensitive env values by default', async () => {
    const { getEnvAction } = await import('./admin.js')

    await writeFile('.env', 'TELEGRAM_BOT_TOKEN=abc\nPINATA_JWT=def\nPUBLIC_VALUE=ok\n', 'utf-8')
    const result = await getEnvAction({})

    expect(result).toEqual({
      TELEGRAM_BOT_TOKEN: '********',
      PINATA_JWT: '********',
      PUBLIC_VALUE: 'ok',
    })
  })

  it('updates env values through a shared action', async () => {
    const { setEnvAction } = await import('./admin.js')

    await setEnvAction({ key: 'EXECUTOR_RELAY_URL', value: 'https://relay.example.com' })
    const content = await readFile('.env', 'utf-8')

    expect(content).toContain('EXECUTOR_RELAY_URL=https://relay.example.com')
  })
})
