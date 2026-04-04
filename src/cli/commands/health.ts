import { loadPersistedAgentControlStatus } from '../../agent-control.js'
import { validateEnv } from '../../config.js'
import { loadRuntimeHealthSnapshot } from '../../runtime-health.js'
import { isRelayEnabled, fetchRelayShortlist } from '../../relay-client.js'
import { getCanonicalOurWallet, getEthBalance } from '../../wallet.js'

const REQUIRED_ENV = ['PRIVATE_KEY', 'OPENROUTER_API_KEY']

interface HealthChecks {
  env: { ok: boolean; missing: string[] }
  wallet: { ok: boolean; address?: string; balanceETH?: string; error?: string }
  relay: { ok: boolean; status: string; error?: string }
}

interface HealthPayload {
  ok: boolean
  checks: HealthChecks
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
  const checks: HealthChecks = {
    env: { ok: false, missing: [] },
    wallet: { ok: false },
    relay: { ok: false, status: 'unknown' },
  }

  // Env check
  const missing = REQUIRED_ENV.filter(k => !process.env[k])
  checks.env = { ok: missing.length === 0, missing }

  // Also run validateEnv for additional validation (but don't override env check result)
  try {
    validateEnv(process.env as Record<string, string | undefined>)
  } catch {
    // ignore — we use REQUIRED_ENV check above as source of truth
  }

  // Wallet check
  let signerWallet = 'unknown'
  try {
    const address = getCanonicalOurWallet()
    signerWallet = address
    const balanceETH = await getEthBalance(address)
    checks.wallet = { ok: true, address, balanceETH }
  } catch (e) {
    checks.wallet = { ok: false, error: String(e) }
  }

  // Relay check
  const relayEnabled = isRelayEnabled()
  if (!relayEnabled) {
    checks.relay = { ok: true, status: 'disabled' }
  } else {
    try {
      const relayResult = await fetchRelayShortlist()
      const ok = relayResult.status === 'success' || relayResult.status === 'disabled'
      checks.relay = { ok, status: relayResult.status }
    } catch (e) {
      checks.relay = { ok: false, status: 'error', error: String(e) }
    }
  }

  const telegramConfigured = Boolean(process.env['TELEGRAM_BOT_TOKEN'])
  const telegramAuthorized = Boolean(process.env['TELEGRAM_CHAT_ID'])

  const control = await loadPersistedAgentControlStatus()
  const runtimeHealth = await loadRuntimeHealthSnapshot()

  const ok =
    checks.env.ok &&
    checks.wallet.ok &&
    checks.relay.ok &&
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
  console.log(`checks: env=${checks.env.ok} wallet=${checks.wallet.ok} relay=${checks.relay.ok}`)
  console.log(`signerWallet=${payload.signerWallet}`)
  console.log(`telegram=${payload.telegram.configured && payload.telegram.authorized ? 'ready' : 'incomplete'}`)
  console.log(`relay=${payload.relay.enabled ? payload.relay.status : 'disabled'}`)
  console.log(`screener=${payload.runtime.screener}`)
  console.log(`manager=${payload.runtime.manager}`)
  console.log(`sources=${Object.entries(payload.sources).map(([source, status]) => `${source}:${status}`).join(', ')}`)
}
