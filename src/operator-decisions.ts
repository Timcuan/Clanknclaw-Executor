import { mkdir, readFile, writeFile } from 'node:fs/promises'

export type OperatorDecision = 'approve' | 'reject' | 'defer'
export type OperatorDecisionLane = 'base' | 'crosschain' | 'copycat'

export interface OperatorDecisionRecord {
  id: string
  decision: OperatorDecision
  focusKey: string
  lane: OperatorDecisionLane
  symbol: string
  address: string
  chain: string
  summary: string
  createdAt: number
}

interface OperatorDecisionStoreShape {
  decisions: OperatorDecisionRecord[]
}

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

export class OperatorDecisionStore {
  private file: string

  constructor(file = 'data/operator-decisions.json') {
    this.file = file
  }

  private async read(): Promise<OperatorDecisionStoreShape> {
    try {
      await ensureDataDir()
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && 'decisions' in parsed && Array.isArray(parsed.decisions)) {
        return { decisions: parsed.decisions as OperatorDecisionRecord[] }
      }
      return { decisions: [] }
    } catch {
      return { decisions: [] }
    }
  }

  private async write(store: OperatorDecisionStoreShape): Promise<void> {
    await ensureDataDir()
    await writeFile(this.file, JSON.stringify(store, null, 2))
  }

  async record(input: Omit<OperatorDecisionRecord, 'id' | 'createdAt'>): Promise<OperatorDecisionRecord> {
    const store = await this.read()
    const record: OperatorDecisionRecord = {
      ...input,
      id: `decision-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
    }
    store.decisions.push(record)
    await this.write(store)
    return record
  }

  async getRecent(limit = 5): Promise<OperatorDecisionRecord[]> {
    const store = await this.read()
    return store.decisions
      .map((d, i) => ({ d, i }))
      .sort((a, b) => b.d.createdAt - a.d.createdAt || b.i - a.i)
      .slice(0, limit)
      .map(({ d }) => d)
  }
}

export const operatorDecisions = new OperatorDecisionStore()
