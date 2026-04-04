import fs from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import type { MarketIntelligence } from './types.js'

interface IntelligenceSnapshot extends MarketIntelligence {
  recordedAt: number
  dayKey: string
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
  private snapshots: IntelligenceSnapshot[] | null = null

  constructor(private readonly file = 'data/intelligence-history.json') {}

  private async load(): Promise<void> {
    if (this.snapshots !== null) return
    try {
      await ensureDataDir()
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && 'snapshots' in parsed && Array.isArray(parsed.snapshots)) {
        this.snapshots = parsed.snapshots as IntelligenceSnapshot[]
        return
      }
    } catch {
      // ignore invalid or missing store
    }
    this.snapshots = []
  }

  private async save(): Promise<void> {
    await ensureDataDir()
    const tmp = `${this.file}.tmp`
    await fs.promises.writeFile(tmp, JSON.stringify({ snapshots: this.snapshots }, null, 2))
    await fs.promises.rename(tmp, this.file)
  }

  async listSnapshots(): Promise<IntelligenceSnapshot[]> {
    await this.load()
    return this.snapshots!
  }

  async pruneOldSnapshots(): Promise<void> {
    const MAX_SNAPSHOTS = 90
    if (this.snapshots === null) return
    if (this.snapshots.length > MAX_SNAPSHOTS) {
      this.snapshots = this.snapshots.slice(-MAX_SNAPSHOTS)
      await this.save()
    }
  }

  async recordSnapshotIfNeeded(intelligence: MarketIntelligence, now = new Date()): Promise<void> {
    await this.load()
    const dayKey = getDayKey(now)
    if (this.snapshots!.some((snapshot) => snapshot.dayKey === dayKey)) {
      return
    }
    this.snapshots!.push({
      ...intelligence,
      recordedAt: now.getTime(),
      dayKey,
    })
    await this.save()
    await this.pruneOldSnapshots()
  }
}

export const intelligenceHistory = new IntelligenceHistory()
