import { mkdir, readFile, writeFile } from 'node:fs/promises'

interface CandidateStore {
  presentedCandidates: Record<string, number>
}

const DEFAULT_FILE = 'data/candidate-memory.json'
const DEFAULT_TTL_MS = 15 * 60 * 1000

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

export class CandidateMemory {
  private file: string
  private ttlMs: number

  constructor(file = DEFAULT_FILE, ttlMs = DEFAULT_TTL_MS) {
    this.file = file
    this.ttlMs = ttlMs
  }

  private async read(): Promise<CandidateStore> {
    try {
      await ensureDataDir()
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (
        parsed &&
        typeof parsed === 'object' &&
        'presentedCandidates' in parsed &&
        parsed.presentedCandidates &&
        typeof parsed.presentedCandidates === 'object'
      ) {
        return { presentedCandidates: parsed.presentedCandidates as Record<string, number> }
      }
      return { presentedCandidates: {} }
    } catch {
      return { presentedCandidates: {} }
    }
  }

  private prune(store: CandidateStore): CandidateStore {
    const cutoff = Date.now() - this.ttlMs
    return {
      presentedCandidates: Object.fromEntries(
        Object.entries(store.presentedCandidates).filter(([, timestamp]) => timestamp >= cutoff),
      ),
    }
  }

  private async write(store: CandidateStore): Promise<void> {
    await ensureDataDir()
    await writeFile(this.file, JSON.stringify(store, null, 2))
  }

  async filterFreshCandidates(candidateKeys: string[]): Promise<string[]> {
    const store = this.prune(await this.read())
    await this.write(store)
    return candidateKeys.filter((key) => !(key in store.presentedCandidates))
  }

  async markCandidatesPresented(candidateKeys: string[]): Promise<void> {
    const store = this.prune(await this.read())
    const now = Date.now()
    for (const key of candidateKeys) {
      store.presentedCandidates[key] = now
    }
    await this.write(store)
  }
}

export const candidateMemory = new CandidateMemory()
