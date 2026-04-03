import { readFile, writeFile } from 'node:fs/promises'
import type { TokenSnapshot } from './types.js'

type MemoryStore = Record<string, TokenSnapshot[]>

export class TokenMemory {
  private file: string

  constructor(file = 'data/token-memory.json') {
    this.file = file
  }

  private async read(): Promise<MemoryStore> {
    try {
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && 'snapshots' in parsed) {
        return (parsed as { snapshots: MemoryStore }).snapshots
      }
      return {}
    } catch {
      return {}
    }
  }

  private async write(store: MemoryStore): Promise<void> {
    await writeFile(this.file, JSON.stringify({ snapshots: store }, null, 2))
  }

  async addSnapshot(tokenAddress: string, snapshot: TokenSnapshot): Promise<void> {
    const store = await this.read()
    const key = tokenAddress.toLowerCase()
    if (!store[key]) store[key] = []
    store[key]!.push(snapshot)
    await this.write(store)
  }

  async getHistory(tokenAddress: string): Promise<TokenSnapshot[]> {
    const store = await this.read()
    return store[tokenAddress.toLowerCase()] ?? []
  }

  async getPastDeploys(): Promise<string[]> {
    const store = await this.read()
    return Object.keys(store)
  }
}

export const tokenMemory = new TokenMemory()
