export type SourceName = 'gmgn' | 'dexscreener' | 'geckoterminal' | 'twitter' | 'base' | 'zora'
export type SourceStatus = 'idle' | 'healthy' | 'degraded' | 'cooldown'

export interface SourceHealthEntry {
  source: SourceName
  status: SourceStatus
  lastAttemptAt: number | null
  lastSuccessAt: number | null
  lastError: string | null
  consecutiveFailures: number
  nextRetryAt: number | null
}

export type SourceHealthSnapshot = Record<SourceName, SourceHealthEntry>

export interface SourceHealthChangeEvent {
  source: SourceName
  previous: SourceHealthEntry
  current: SourceHealthEntry
}

const SOURCE_NAMES: SourceName[] = ['gmgn', 'dexscreener', 'geckoterminal', 'twitter', 'base', 'zora']

function createEntry(source: SourceName): SourceHealthEntry {
  return {
    source,
    status: 'idle',
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastError: null,
    consecutiveFailures: 0,
    nextRetryAt: null,
  }
}

function createState(): SourceHealthSnapshot {
  return {
    gmgn: createEntry('gmgn'),
    dexscreener: createEntry('dexscreener'),
    geckoterminal: createEntry('geckoterminal'),
    twitter: createEntry('twitter'),
    base: createEntry('base'),
    zora: createEntry('zora'),
  }
}

let state = createState()
const listeners = new Set<(event: SourceHealthChangeEvent) => void>()
const snapshotListeners = new Set<(snapshot: SourceHealthSnapshot) => void>()

function cloneState(): SourceHealthSnapshot {
  return Object.fromEntries(
    SOURCE_NAMES.map((source) => [source, { ...state[source] }]),
  ) as SourceHealthSnapshot
}

export const sourceHealth = {
  touch(source: SourceName): void {
    state[source] = { ...state[source], lastAttemptAt: Date.now() }
  },

  markSuccess(source: SourceName): void {
    const now = Date.now()
    const previous = { ...state[source] }
    state[source] = {
      ...state[source],
      status: 'healthy',
      lastAttemptAt: now,
      lastSuccessAt: now,
      lastError: null,
      consecutiveFailures: 0,
      nextRetryAt: null,
    }
    emitChange(source, previous, state[source])
  },

  markFailure(source: SourceName, error: string, nextRetryAt: number | null = null): void {
    const now = Date.now()
    const previous = { ...state[source] }
    state[source] = {
      ...state[source],
      status: nextRetryAt !== null && nextRetryAt > now ? 'cooldown' : 'degraded',
      lastAttemptAt: now,
      lastError: error,
      consecutiveFailures: state[source].consecutiveFailures + 1,
      nextRetryAt,
    }
    emitChange(source, previous, state[source])
  },
}

function emitChange(source: SourceName, previous: SourceHealthEntry, current: SourceHealthEntry): void {
  const event: SourceHealthChangeEvent = { source, previous, current }
  for (const listener of listeners) {
    listener(event)
  }
  const snapshot = cloneState()
  for (const listener of snapshotListeners) {
    listener(snapshot)
  }
}

export function onSourceHealthChange(listener: (event: SourceHealthChangeEvent) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSourceHealth(): SourceHealthSnapshot {
  return cloneState()
}

export function onSourceHealthSnapshot(listener: (snapshot: SourceHealthSnapshot) => void): () => void {
  snapshotListeners.add(listener)
  return () => {
    snapshotListeners.delete(listener)
  }
}

export function resetSourceHealth(): void {
  state = createState()
  listeners.clear()
  snapshotListeners.clear()
}
