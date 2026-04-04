import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import type { SourceHealthSnapshot } from './source-health.js'

let runtimeHealthWriteQueue: Promise<void> = Promise.resolve()

function withRuntimeHealthLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = runtimeHealthWriteQueue.then(fn)
  runtimeHealthWriteQueue = result.then(
    () => {},
    () => {},
  )
  return result
}

export interface RelayRuntimeHealth {
  enabled: boolean
  status: 'disabled' | 'healthy' | 'stale' | 'failed' | 'unknown'
  lastAttemptAt: number | null
  lastSuccessAt: number | null
  lastLatencyMs: number | null
  lastError: string | null
}

export interface RuntimeHealthSnapshot {
  updatedAt: number | null
  telegram: {
    status: 'disabled' | 'starting' | 'ready' | 'retrying' | 'failed'
    lastError: string | null
    lastStartedAt: number | null
  }
  relay: RelayRuntimeHealth
  sources: SourceHealthSnapshot | null
}

const DEFAULT_RUNTIME_HEALTH_FILE = 'data/runtime-health.json'

const DEFAULT_RUNTIME_HEALTH: RuntimeHealthSnapshot = {
  updatedAt: null,
  telegram: {
    status: 'disabled',
    lastError: null,
    lastStartedAt: null,
  },
  relay: {
    enabled: false,
    status: 'disabled',
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastLatencyMs: null,
    lastError: null,
  },
  sources: null,
}

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

export async function loadRuntimeHealthSnapshot(
  file = DEFAULT_RUNTIME_HEALTH_FILE,
): Promise<RuntimeHealthSnapshot> {
  try {
    const raw = await readFile(file, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<RuntimeHealthSnapshot>
    return {
      updatedAt: parsed.updatedAt ?? null,
      telegram: {
        ...DEFAULT_RUNTIME_HEALTH.telegram,
        ...(parsed.telegram ?? {}),
      },
      relay: {
        ...DEFAULT_RUNTIME_HEALTH.relay,
        ...(parsed.relay ?? {}),
      },
      sources: parsed.sources ?? null,
    }
  } catch {
    return {
      updatedAt: DEFAULT_RUNTIME_HEALTH.updatedAt,
      telegram: { ...DEFAULT_RUNTIME_HEALTH.telegram },
      relay: { ...DEFAULT_RUNTIME_HEALTH.relay },
      sources: DEFAULT_RUNTIME_HEALTH.sources,
    }
  }
}

export async function persistRuntimeHealthSnapshot(
  patch: Partial<RuntimeHealthSnapshot>,
  file = DEFAULT_RUNTIME_HEALTH_FILE,
): Promise<RuntimeHealthSnapshot> {
  await ensureDataDir()
  return withRuntimeHealthLock(async () => {
    const current = await loadRuntimeHealthSnapshot(file)
    const next: RuntimeHealthSnapshot = {
      updatedAt: Date.now(),
      telegram: {
        ...current.telegram,
        ...(patch.telegram ?? {}),
      },
      relay: {
        ...current.relay,
        ...(patch.relay ?? {}),
      },
      sources: patch.sources !== undefined ? patch.sources : current.sources,
    }
    const tmp = `${file}.tmp`
    await writeFile(tmp, JSON.stringify(next, null, 2))
    await rename(tmp, file)
    return next
  })
}
