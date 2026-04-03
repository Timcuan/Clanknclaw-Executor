import { mkdir, readFile, writeFile } from 'node:fs/promises'

interface SocialSignalStore {
  seenTweetIds: Record<string, number>
}

const DEFAULT_FILE = 'data/social-signals.json'
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000

async function ensureDataDir(): Promise<void> {
  await mkdir('data', { recursive: true })
}

export class SocialSignalMemory {
  private file: string
  private ttlMs: number

  constructor(file = DEFAULT_FILE, ttlMs = DEFAULT_TTL_MS) {
    this.file = file
    this.ttlMs = ttlMs
  }

  private async read(): Promise<SocialSignalStore> {
    try {
      await ensureDataDir()
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (
        parsed &&
        typeof parsed === 'object' &&
        'seenTweetIds' in parsed &&
        parsed.seenTweetIds &&
        typeof parsed.seenTweetIds === 'object'
      ) {
        return { seenTweetIds: parsed.seenTweetIds as Record<string, number> }
      }
      return { seenTweetIds: {} }
    } catch {
      return { seenTweetIds: {} }
    }
  }

  private prune(store: SocialSignalStore): SocialSignalStore {
    const cutoff = Date.now() - this.ttlMs
    const seenTweetIds = Object.fromEntries(
      Object.entries(store.seenTweetIds).filter(([, timestamp]) => timestamp >= cutoff),
    )
    return { seenTweetIds }
  }

  private async write(store: SocialSignalStore): Promise<void> {
    await ensureDataDir()
    await writeFile(this.file, JSON.stringify(store, null, 2))
  }

  async filterUnseen(tweetIds: string[]): Promise<string[]> {
    const store = this.prune(await this.read())
    const unseen = tweetIds.filter((id) => !(id in store.seenTweetIds))
    await this.write(store)
    return unseen
  }

  async markSeen(tweetIds: string[]): Promise<void> {
    const store = this.prune(await this.read())
    const now = Date.now()
    for (const tweetId of tweetIds) {
      store.seenTweetIds[tweetId] = now
    }
    await this.write(store)
  }
}

export const socialSignalMemory = new SocialSignalMemory()
