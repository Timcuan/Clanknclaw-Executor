import { readFile, writeFile } from 'node:fs/promises'

const CACHE_FILE = 'data/pinata-cache.json'
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

interface CacheEntry {
  ipfsHash: string
  expiresAt: number
}

type CacheData = Record<string, CacheEntry>

let cacheWriteQueue: Promise<void> = Promise.resolve()

export class PinataCache {
  private cache: CacheData = {}

  async init(): Promise<void> {
    try {
      const raw = await readFile(CACHE_FILE, 'utf-8')
      this.cache = JSON.parse(raw)
      this.cleanup()
    } catch {
      this.cache = {}
    }
  }

  get(imageUrl: string): string | null {
    const entry = this.cache[imageUrl]
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
      delete this.cache[imageUrl]
      return null
    }
    return entry.ipfsHash
  }

  async set(imageUrl: string, ipfsHash: string, ttlMs = DEFAULT_TTL_MS): Promise<void> {
    this.cache[imageUrl] = {
      ipfsHash,
      expiresAt: Date.now() + ttlMs,
    }
    await this.persist()
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [url, entry] of Object.entries(this.cache)) {
      if (now > entry.expiresAt) delete this.cache[url]
    }
  }

  private async persist(): Promise<void> {
    const fn = async () => {
      try {
        await writeFile(CACHE_FILE, JSON.stringify(this.cache, null, 2))
      } catch (err) {
        console.error('Failed to persist Pinata cache:', err)
      }
    }
    cacheWriteQueue = cacheWriteQueue.then(fn).catch(() => {})
    return cacheWriteQueue
  }
}

export const pinataCache = new PinataCache()
