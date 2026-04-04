import { loadPersistedAgentControlStatus } from '../../agent-control.js'
import { validateEnv } from '../../config.js'
import { loadRuntimeHealthSnapshot } from '../../runtime-health.js'
import { getSignerWallet } from '../../wallet.js'
import { isRelayEnabled, fetchRelayShortlist } from '../../relay-client.js'

interface HealthPayload {
  ok: boolean
  checks: {
    env: boolean
    wallet: boolean
    relay: boolean | 'disabled'
  }
  signerWallet: string
  telegram: {
    configured: boolean
    authorized: boolean
    status: string
  }
  relay: {
    enabled: boolean
    status: string
    lastAttemptAt: number | null
    lastSuccessAt: number | null
    lastError: string | null
  }
  runtime: {
    screener: 'running' | 'paused'
    manager: 'running' | 'paused'
  }
  sources: Record<string, string>
}

export async function healthCli(opts: { json?: boolean }): Promise<void> {
  const checks = {
    env: false,
    wallet: false,
    relay: false as boolean | 'disabled',
  }

  // Env check
  try {
    validateEnv(process.env as Record<string, string | undefined>)
    checks.env = true
  } catch {
    // console.error('Env validation failed:', String(err));
  }

  // Wallet check
  let signerWallet = 'unknown'
  try {
    signerWallet = getSignerWallet()
    checks.wallet = true
  } catch {
    // console.error('Wallet validation failed:', String(err));
  }

  // Relay check
  const relayEnabled = isRelayEnabled()
  if (!relayEnabled) {
    checks.relay = 'disabled'
  } else {
    try {
      const relayResult = await fetchRelayShortlist()
      checks.relay = relayResult.status === 'success' || relayResult.status === 'stale'
    } catch {
      checks.relay = false
    }
  }

  const telegramConfigured = Boolean(process.env['TELEGRAM_BOT_TOKEN'])
  const telegramAuthorized = Boolean(process.env['TELEGRAM_CHAT_ID'])

  const control = await loadPersistedAgentControlStatus()
  const runtimeHealth = await loadRuntimeHealthSnapshot()

  const ok = 
    checks.env && 
    checks.wallet && 
    (checks.relay === 'disabled' || checks.relay === true) &&
    telegramConfigured &&
    telegramAuthorized

  const payload: HealthPayload = {
    ok,
    checks,
    signerWallet,
    telegram: {
      configured: telegramConfigured,
      authorized: telegramAuthorized,
      status: runtimeHealth.telegram.status,
    },
    relay: {
      enabled: runtimeHealth.relay.enabled,
      status: runtimeHealth.relay.status,
      lastAttemptAt: runtimeHealth.relay.lastAttemptAt,
      lastSuccessAt: runtimeHealth.relay.lastSuccessAt,
      lastError: runtimeHealth.relay.lastError,
    },
    runtime: {
      screener: control.agents.screener.enabled ? 'running' : 'paused',
      manager: control.agents.manager.enabled ? 'running' : 'paused',
    },
    sources: Object.fromEntries(
      Object.entries(runtimeHealth.sources ?? {}).map(([source, entry]) => [source, entry.status]),
    ),
  }

  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2))
    return
  }

  console.log(`ok=${payload.ok}`)
  console.log(`checks: env=${checks.env} wallet=${checks.wallet} relay=${checks.relay}`)
  console.log(`signerWallet=${payload.signerWallet}`)
  console.log(`telegram=${payload.telegram.configured && payload.telegram.authorized ? 'ready' : 'incomplete'}`)
  console.log(`relay=${payload.relay.enabled ? payload.relay.status : 'disabled'}`)
  console.log(`screener=${payload.runtime.screener}`)
  console.log(`manager=${payload.runtime.manager}`)
  console.log(`sources=${Object.entries(payload.sources).map(([source, status]) => `${source}:${status}`).join(', ')}`)
}
