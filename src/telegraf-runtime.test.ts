import { describe, expect, it } from 'vitest'
import { normalizeTelegramRuntimeError, wrapTelegrafApiClient } from './telegraf-runtime.js'

describe('telegraf-runtime', () => {
  it('normalizes readonly redaction failures into retryable errors', () => {
    const readonlyError = new TypeError('Attempted to assign to readonly property.')
    const normalized = normalizeTelegramRuntimeError(readonlyError)

    expect(normalized).toBeInstanceOf(Error)
    expect(normalized).not.toBe(readonlyError)
    expect(normalized.message).toContain('Retrying the request is safe')
  })

  it('wraps telegraf api client once and normalizes thrown errors', async () => {
    class FakeApiClient {
      async callApi(_method: string): Promise<never> {
        throw new TypeError('Attempted to assign to readonly property.')
      }
    }

    expect(wrapTelegrafApiClient(FakeApiClient)).toBe(true)
    expect(wrapTelegrafApiClient(FakeApiClient)).toBe(false)

    const client = new FakeApiClient()
    await expect(client.callApi('getMe')).rejects.toThrow(/Retrying the request is safe/)
  })
})
