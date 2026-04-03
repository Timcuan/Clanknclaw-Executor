import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockSendMessage, mockGetConfig } = vi.hoisted(() => ({
  mockSendMessage: vi.fn().mockResolvedValue(undefined),
  mockGetConfig: vi.fn(),
}))

vi.mock('../telegram.js', async () => {
  const actual = await vi.importActual<typeof import('../telegram.js')>('../telegram.js')
  return {
    ...actual,
    getTelegrafBot: vi.fn(),
  }
})

vi.mock('../config.js', () => ({
  getConfig: mockGetConfig,
}))

describe('telegram notification level gating', () => {
  beforeEach(() => {
    vi.resetModules()
    mockGetConfig.mockResolvedValue({
      operations: {
        notificationLevel: 'warning',
      },
    })
    process.env['TELEGRAM_BOT_TOKEN'] = 'test:token'
    process.env['TELEGRAM_CHAT_ID'] = '123456'
  })

  it('skips info notifications when threshold is warning', async () => {
    const telegram = await import('../telegram.js')
    const spy = vi.spyOn(telegram, 'sendMessage').mockResolvedValue(null)

    const result = await telegram.sendAutonomousMessage('test', 'info')

    expect(result).toBeNull()
    spy.mockRestore()
  })
})
