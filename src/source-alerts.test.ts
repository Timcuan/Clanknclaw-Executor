import { beforeEach, describe, expect, it, vi } from 'vitest'

const { notify } = vi.hoisted(() => ({
  notify: vi.fn().mockResolvedValue(undefined),
}))

describe('source alerts', () => {
  beforeEach(async () => {
    vi.resetModules()
    notify.mockClear()
    process.env['ALERT_HISTORY_FILE'] = `/tmp/executor-alert-history-${Date.now()}-${Math.random()}.json`
  })

  it('alerts once when a normal source enters degraded state and does not spam the same state', async () => {
    const { initializeSourceAlerts } = await import('./source-alerts.js')
    const { resetSourceHealth, sourceHealth } = await import('./source-health.js')
    resetSourceHealth()
    await initializeSourceAlerts(notify)

    sourceHealth.markFailure('dexscreener', 'http 500')
    sourceHealth.markFailure('dexscreener', 'http 500')
    await vi.waitFor(() => {
      expect(notify).toHaveBeenCalledTimes(1)
    })
    expect(notify.mock.calls[0]?.[0]).toContain('dexscreener')
  })

  it('alerts recovery after a suppressed gmgn 403 cooldown', async () => {
    const { initializeSourceAlerts } = await import('./source-alerts.js')
    const { resetSourceHealth, sourceHealth } = await import('./source-health.js')
    resetSourceHealth()
    await initializeSourceAlerts(notify)

    sourceHealth.markFailure('gmgn', 'http 403', Date.now() + 60_000)
    sourceHealth.markSuccess('gmgn')
    await vi.waitFor(() => {
      expect(notify).toHaveBeenCalledTimes(1)
    })
    expect(notify.mock.calls[0]?.[0]).toContain('recovered')
  })

  it('suppresses noisy gmgn 403 cooldown alerts', async () => {
    const { initializeSourceAlerts } = await import('./source-alerts.js')
    const { resetSourceHealth, sourceHealth } = await import('./source-health.js')
    resetSourceHealth()
    await initializeSourceAlerts(notify)

    sourceHealth.markFailure('gmgn', 'http 403', Date.now() + 60_000)
    await vi.waitFor(() => {
      expect(notify).not.toHaveBeenCalled()
    })
  })

  it('suppresses non-actionable gmgn cooldown-active alerts', async () => {
    const { initializeSourceAlerts } = await import('./source-alerts.js')
    const { resetSourceHealth, sourceHealth } = await import('./source-health.js')
    resetSourceHealth()
    await initializeSourceAlerts(notify)

    sourceHealth.markFailure('gmgn', 'cooldown active', Date.now() + 60_000)
    await vi.waitFor(() => {
      expect(notify).not.toHaveBeenCalled()
    })
  })
})
