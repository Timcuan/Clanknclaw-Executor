import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rm } from 'node:fs/promises'

describe('agent control', () => {
  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-29T09:00:00+07:00'))
  })

  it('starts agents, runs immediately, and reports status', async () => {
    const file = 'data/test-agent-control-1.json'
    await rm(file, { force: true })
    const screener = vi.fn().mockResolvedValue('ok')
    const manager = vi.fn().mockResolvedValue('ok')
    const {
      initializeAgentControl,
      getAgentControlStatus,
      setAgentControl,
    } = await import('./agent-control.js')

    await initializeAgentControl({ screener, manager }, file)
    await setAgentControl({ target: 'screener', action: 'start' })
    await vi.runAllTicks()

    expect(screener).toHaveBeenCalledTimes(1)
    expect(getAgentControlStatus().agents.screener.enabled).toBe(true)
    expect(getAgentControlStatus().agents.screener.nextRunAt).not.toBeNull()
  })

  it('pauses and resumes agent loops', async () => {
    const file = 'data/test-agent-control-2.json'
    await rm(file, { force: true })
    const screener = vi.fn().mockResolvedValue('ok')
    const manager = vi.fn().mockResolvedValue('ok')
    const { initializeAgentControl, setAgentControl, getAgentControlStatus } = await import('./agent-control.js')

    await initializeAgentControl({ screener, manager }, file)
    await setAgentControl({ target: 'screener', action: 'start' })
    await setAgentControl({ target: 'screener', action: 'pause' })

    expect(getAgentControlStatus().agents.screener.enabled).toBe(false)
    expect(getAgentControlStatus().agents.screener.nextRunAt).toBeNull()

    await setAgentControl({ target: 'screener', action: 'resume' })
    expect(getAgentControlStatus().agents.screener.enabled).toBe(true)
  })

  it('schedules future stop actions by local hour string', async () => {
    const file = 'data/test-agent-control-3.json'
    await rm(file, { force: true })
    const screener = vi.fn().mockResolvedValue('ok')
    const manager = vi.fn().mockResolvedValue('ok')
    const { initializeAgentControl, setAgentControl, getAgentControlStatus } = await import('./agent-control.js')

    await initializeAgentControl({ screener, manager }, file)
    await setAgentControl({ target: 'screener', action: 'start' })
    // Use ISO timestamp so the test is timezone-agnostic (HH:MM depends on local tz)
    const stopAt = new Date(Date.now() + 5 * 60 * 1000).toISOString()
    await setAgentControl({ target: 'screener', action: 'schedule_stop', at: stopAt })

    const status = getAgentControlStatus()
    expect(status.agents.screener.scheduledAction?.action).toBe('stop')
    expect(status.agents.screener.scheduledAction?.at).not.toBeNull()

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
    expect(getAgentControlStatus().agents.screener.enabled).toBe(false)
  })

  it('persists status and intervals across reinitialization', async () => {
    const file = 'data/test-agent-control-4.json'
    await rm(file, { force: true })
    const screener = vi.fn().mockResolvedValue('ok')
    const manager = vi.fn().mockResolvedValue('ok')
    let mod = await import('./agent-control.js')

    await mod.initializeAgentControl({ screener, manager }, file)
    await mod.setAgentControl({ target: 'screener', action: 'pause' })
    await mod.setAgentControl({ target: 'manager', action: 'set_interval', intervalMinutes: 7 })

    vi.resetModules()
    mod = await import('./agent-control.js')
    await mod.initializeAgentControl({ screener, manager }, file)

    const status = mod.getAgentControlStatus()
    expect(status.agents.screener.enabled).toBe(false)
    expect(status.agents.manager.intervalMs).toBe(7 * 60_000)
  })

  it('loads persisted status for external CLI readers', async () => {
    const file = 'data/test-agent-control-5.json'
    await rm(file, { force: true })
    const screener = vi.fn().mockResolvedValue('ok')
    const manager = vi.fn().mockResolvedValue('ok')
    let mod = await import('./agent-control.js')

    await mod.initializeAgentControl({ screener, manager }, file)
    await mod.setAgentControl({ target: 'screener', action: 'start' })

    vi.resetModules()
    mod = await import('./agent-control.js')
    const status = await mod.loadPersistedAgentControlStatus(file)

    expect(status.agents.screener.enabled).toBe(true)
    expect(status.agents.screener.intervalMs).toBe(5 * 60_000)
  })

  it('clears run timers on shutdown so the process can exit cleanly', async () => {
    const file = 'data/test-agent-control-6.json'
    await rm(file, { force: true })
    const screener = vi.fn().mockResolvedValue('ok')
    const manager = vi.fn().mockResolvedValue('ok')
    const {
      initializeAgentControl,
      getAgentControlStatus,
      setAgentControl,
      shutdownAgentControl,
    } = await import('./agent-control.js')

    await initializeAgentControl({ screener, manager }, file)
    await setAgentControl({ target: 'screener', action: 'start' })
    expect(getAgentControlStatus().agents.screener.nextRunAt).not.toBeNull()

    await shutdownAgentControl()

    expect(getAgentControlStatus().agents.screener.nextRunAt).toBeNull()
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    expect(screener).toHaveBeenCalledTimes(1)
  })
})
