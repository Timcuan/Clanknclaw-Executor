import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { onSourceHealthChange, type SourceHealthChangeEvent } from './source-health.js'
import { createLogger } from './logger.js'

const log = createLogger('source-alerts')
type SourceAlertNotifier = (message: string) => Promise<unknown>

const DEFAULT_COOLDOWN_MS = 6 * 60 * 60_000
const MAX_ALERT_HISTORY = 100

let lastAlertKeys = new Map<string, number>()
let teardown: (() => void) | null = null

function sanitizeAlertMessage(msg: string): string {
  const noStack = msg.replace(/\n\s+at\s+.*/g, '')
  return noStack.length > 200 ? `${noStack.slice(0, 197)}...` : noStack
}

function getHistoryFile(): string {
  return process.env['ALERT_HISTORY_FILE'] || 'data/alert-history.json'
}

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

async function loadAlertHistory(): Promise<void> {
  try {
    const raw = await readFile(getHistoryFile(), 'utf-8')
    const parsed = JSON.parse(raw) as Record<string, number>
    lastAlertKeys = new Map()
    for (const [k, v] of Object.entries(parsed)) {
      lastAlertKeys.set(k, Number(v))
    }
    log.info({ count: lastAlertKeys.size }, 'Loaded alert history')
  } catch (err) {
    log.info('No alert history found, starting fresh')
    lastAlertKeys = new Map()
  }
}

async function saveAlertHistory(): Promise<void> {
  try {
    await ensureDataDir()
    const payload = Object.fromEntries(lastAlertKeys.entries())
    await writeFile(getHistoryFile(), JSON.stringify(payload, null, 2))
  } catch (err) {
    log.error({ err }, 'Failed to save alert history')
  }
}

async function shouldNotify(key: string): Promise<boolean> {
  const last = lastAlertKeys.get(key)
  const now = Date.now()
  if (last && now - last < DEFAULT_COOLDOWN_MS) {
    return false
  }
  lastAlertKeys.set(key, now)
  // Prune oldest entries beyond cap
  if (lastAlertKeys.size > MAX_ALERT_HISTORY) {
    const oldest = [...lastAlertKeys.entries()].sort((a, b) => a[1] - b[1])[0]
    if (oldest) lastAlertKeys.delete(oldest[0])
  }
  await saveAlertHistory()
  return true
}

async function buildMessage(event: SourceHealthChangeEvent): Promise<string|null> {
  const { source, previous, current } = event
  const normalizedError = (current.lastError ?? '').toLowerCase()

  // Silence known noisy/trash sources during intermittent outages
  if (source === 'gmgn' && current.status === 'cooldown') return null
  if (source === 'twitter' && normalizedError === 'missing api key') return null
  if (source === 'geckoterminal' && normalizedError.includes('http error')) return null

  if (current.status === previous.status && current.lastError === previous.lastError) {
    return null
  }

  if ((current.status === 'degraded' || current.status === 'cooldown') && (await shouldNotify(`${source}:${current.status}`))) {
    return `Source ${source} ${current.status}: ${sanitizeAlertMessage(current.lastError ?? 'unknown error')}`
  }

  // Anti-flap: Ignore recovery if we notified degraded/cooldown in the last 15 minutes
  const ANTI_FLAP_WINDOW_MS = 15 * 60_000
  const lastDegraded = lastAlertKeys.get(`${source}:degraded`) || 0
  const lastCooldown = lastAlertKeys.get(`${source}:cooldown`) || 0
  const recentlyNotifiedProblem = Date.now() - Math.max(lastDegraded, lastCooldown) < ANTI_FLAP_WINDOW_MS

  if (
    (previous.status === 'degraded' || previous.status === 'cooldown') &&
    current.status === 'healthy' &&
    !recentlyNotifiedProblem &&
    (await shouldNotify(`${source}:healthy`))
  ) {
    return `Source ${source} recovered and is healthy again`
  }

  return null
}

export async function initializeSourceAlerts(notify: SourceAlertNotifier): Promise<void> {
  await loadAlertHistory()
  teardown?.()
  teardown = onSourceHealthChange(async (event) => {
    const message = await buildMessage(event)
    if (!message) return
    void notify(message)
  })
}
