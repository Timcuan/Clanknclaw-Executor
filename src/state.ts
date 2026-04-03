import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import type { Address } from 'viem'
import type { DeployedToken, Chain } from './types.js'

await mkdir('data', { recursive: true })

export class StateManager {
  private file: string
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(file = 'data/state.json') {
    this.file = file
  }

  private withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
    let resolve!: () => void
    const next = new Promise<void>((r) => {
      resolve = r
    })
    const result = this.writeQueue.then(fn).finally(resolve)
    this.writeQueue = next
    return result
  }

  private async read(): Promise<{ deployedTokens: DeployedToken[] }> {
    try {
      const raw = await readFile(this.file, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (
        parsed &&
        typeof parsed === 'object' &&
        'deployedTokens' in parsed &&
        Array.isArray(parsed.deployedTokens)
      ) {
        return { deployedTokens: parsed.deployedTokens as DeployedToken[] }
      }
      return { deployedTokens: [] }
    } catch {
      return { deployedTokens: [] }
    }
  }

  private async write(data: { deployedTokens: DeployedToken[] }): Promise<void> {
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(data, null, 2))
    await rename(tmp, this.file)
  }

  async addToken(token: DeployedToken): Promise<void> {
    return this.withWriteLock(async () => {
      const data = await this.read()
      data.deployedTokens.push(token)
      await this.write(data)
    })
  }

  async getToken(address: Address): Promise<DeployedToken | null> {
    const { deployedTokens } = await this.read()
    return deployedTokens.find((t) => t.address.toLowerCase() === address.toLowerCase()) ?? null
  }

  async listTokens(status?: DeployedToken['status']): Promise<DeployedToken[]> {
    const { deployedTokens } = await this.read()
    if (!status) return deployedTokens
    return deployedTokens.filter((t) => t.status === status)
  }

  async isDeployedRecently(
    symbol: string,
    windowDays = 7,
  ): Promise<{ blocked: boolean; reason?: string; unblocksAt?: string }> {
    const { deployedTokens } = await this.read()
    const windowMs = windowDays * 24 * 60 * 60 * 1000
    const windowStart = Date.now() - windowMs

    const match = deployedTokens.find(
      (t) =>
        t.symbol.toLowerCase() === symbol.toLowerCase() &&
        t.deployedAt > windowStart,
    )

    if (!match) return { blocked: false }

    const unblocksAtMs = match.deployedAt + windowMs
    const daysAgo = Math.floor((Date.now() - match.deployedAt) / (24 * 60 * 60 * 1000))

    return {
      blocked: true,
      reason: `$${symbol} deployed ${daysAgo}d ago on ${match.sourceChain} — within ${windowDays}d cooldown`,
      unblocksAt: new Date(unblocksAtMs).toISOString(),
    }
  }

  async updateToken(address: Address, updates: Partial<DeployedToken>): Promise<void> {
    return this.withWriteLock(async () => {
      const data = await this.read()
      const idx = data.deployedTokens.findIndex(
        (t) => t.address.toLowerCase() === address.toLowerCase(),
      )
      if (idx === -1) throw new Error(`Token not found in state: ${address}`)
      data.deployedTokens[idx] = { ...data.deployedTokens[idx]!, ...updates }
      await this.write(data)
    })
  }

  async isDeployed(sourceSymbol: string, sourceChain: Chain): Promise<boolean> {
    const { deployedTokens } = await this.read()
    return deployedTokens.some(
      (t) =>
        t.sourceTokenSymbol.toUpperCase() === sourceSymbol.toUpperCase() &&
        t.sourceChain === sourceChain,
    )
  }

  async isBlacklisted(address: string): Promise<boolean> {
    try {
      const raw = await readFile('data/token-blacklist.json', 'utf-8')
      const list = JSON.parse(raw) as string[]
      return list.map((a) => a.toLowerCase()).includes(address.toLowerCase())
    } catch {
      return false
    }
  }
}

export const state = new StateManager()
