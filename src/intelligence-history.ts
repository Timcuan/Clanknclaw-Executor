import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { MarketIntelligence } from './types.js'

interface IntelligenceSnapshot extends MarketIntelligence {
  recordedAt: number
  dayKey: string
}

interface IntelligenceHistoryStore {
  snapshots: IntelligenceSnapshot[]
}

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

function getDayKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export class IntelligenceHistory {
  constructor(private readonly file = 'data/intelligence-history.json') {}

  private async read(): Promise<IntelligenceHistoryStore> {
    try {
      await ensureDataDir()
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && 'snapshots' in parsed && Array.isArray(parsed.snapshots)) {
        return { snapshots: parsed.snapshots as IntelligenceSnapshot[] }
      }
    } catch {
      // ignore invalid or missing store
    }
    return { snapshots: [] }
  }

  private async write(store: IntelligenceHistoryStore): Promise<void> {
    await ensureDataDir()
    await writeFile(this.file, JSON.stringify(store, null, 2))
  }

  async listSnapshots(): Promise<IntelligenceSnapshot[]> {
    const store = await this.read()
    return store.snapshots
  }

  async recordSnapshotIfNeeded(intelligence: MarketIntelligence, now = new Date()): Promise<void> {
    const store = await this.read()
    const dayKey = getDayKey(now)
    if (store.snapshots.some((snapshot) => snapshot.dayKey === dayKey)) {
      return
    }
    store.snapshots.push({
      ...intelligence,
      recordedAt: now.getTime(),
      dayKey,
    })
    await this.write(store)
  }
}

export const intelligenceHistory = new IntelligenceHistory()
