import { readFile, writeFile } from 'node:fs/promises'
import type { Address } from 'viem'
import type { TrackedWallet } from './types.js'
import { createLogger } from './logger.js'
import { SmartWalletsPolicySchema } from './config/domains/smart-wallets.js'

const log = createLogger('tracked-wallets')

interface SmartWalletUsageState {
  address: Address
  lastUsed: number
  usageCount: number
}

interface WalletPolicyStore {
  wallets: Array<{
    address: string
    label: string
    category: TrackedWallet['category']
    tags: string[]
    enabled?: boolean
  }>
}

interface WalletStateStore { wallets: SmartWalletUsageState[] }

interface SelectOptions {
  preferredTags?: string[]
  preferredCategory?: TrackedWallet['category']
  excludeRecentHours?: number
}

export class TrackedWalletManager {
  private sourceFile: string
  private stateFile: string

  constructor(sourceFile = 'config/smart-wallets.json', stateFile = 'data/tracked-wallet-state.json') {
    this.sourceFile = sourceFile
    this.stateFile = stateFile
  }

  private async readPolicy(): Promise<WalletPolicyStore> {
    try {
      const raw = await readFile(this.sourceFile, 'utf-8')
      return SmartWalletsPolicySchema.parse(JSON.parse(raw) as unknown)
    } catch {
      return { wallets: [] }
    }
  }

  private async writePolicy(store: WalletPolicyStore): Promise<void> {
    await writeFile(this.sourceFile, JSON.stringify(store, null, 2))
  }

  private async readState(): Promise<WalletStateStore> {
    try {
      const raw = await readFile(this.stateFile, 'utf-8')
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && 'wallets' in parsed && Array.isArray(parsed.wallets)) {
        return { wallets: parsed.wallets as SmartWalletUsageState[] }
      }
      return { wallets: [] }
    } catch {
      return { wallets: [] }
    }
  }

  private async writeState(store: WalletStateStore): Promise<void> {
    await writeFile(this.stateFile, JSON.stringify(store, null, 2))
  }

  async listAll(): Promise<TrackedWallet[]> {
    const [policy, state] = await Promise.all([this.readPolicy(), this.readState()])
    return policy.wallets
      .filter((wallet) => wallet.enabled !== false)
      .map((wallet) => {
        const usage = state.wallets.find((entry) => entry.address.toLowerCase() === wallet.address.toLowerCase())
        return {
          address: wallet.address as Address,
          label: wallet.label,
          category: wallet.category,
          tags: wallet.tags,
          lastUsed: usage?.lastUsed ?? 0,
          usageCount: usage?.usageCount ?? 0,
        }
      })
  }

  async getPoolSize(): Promise<number> {
    const wallets = await this.listAll()
    return wallets.length
  }

  async selectWallet(options: SelectOptions = {}): Promise<TrackedWallet | null> {
    const wallets = await this.listAll()
    const { preferredTags = [], preferredCategory, excludeRecentHours = 48 } = options

    const cutoff = Date.now() - excludeRecentHours * 3600 * 1000

    const eligible = wallets.filter((w) => {
      if (excludeRecentHours > 0 && w.lastUsed > cutoff) return false
      return true
    })

    if (eligible.length === 0) {
      log.warn('No eligible wallets — falling back to full pool')
      return wallets[Math.floor(Math.random() * wallets.length)] ?? null
    }

    // Score: tag match (2pts each) + category match (3pts) + inverse usageCount
    const scored = eligible.map((w) => {
      let score = 0
      for (const tag of preferredTags) {
        if (w.tags.includes(tag)) score += 2
      }
      if (preferredCategory && w.category === preferredCategory) score += 3
      score -= w.usageCount * 0.5
      return { wallet: w, score }
    })

    scored.sort((a, b) => b.score - a.score)
    return scored[0]?.wallet ?? null
  }

  async markUsed(address: Address): Promise<void> {
    const store = await this.readState()
    const wallet = store.wallets.find(
      (w) => w.address.toLowerCase() === address.toLowerCase(),
    )
    if (!wallet) {
      store.wallets.push({
        address,
        lastUsed: Date.now(),
        usageCount: 1,
      })
      await this.writeState(store)
      return
    }
    wallet.lastUsed = Date.now()
    wallet.usageCount += 1
    await this.writeState(store)
  }

  async addWallet(wallet: TrackedWallet): Promise<void> {
    const store = await this.readPolicy()
    store.wallets.push({
      address: wallet.address,
      label: wallet.label,
      category: wallet.category,
      tags: wallet.tags,
      enabled: true,
    })
    await this.writePolicy(store)
  }

  async removeWallet(address: Address): Promise<void> {
    const [policy, state] = await Promise.all([this.readPolicy(), this.readState()])
    policy.wallets = policy.wallets.filter(
      (w) => w.address.toLowerCase() !== address.toLowerCase(),
    )
    state.wallets = state.wallets.filter(
      (w) => w.address.toLowerCase() !== address.toLowerCase(),
    )
    await Promise.all([this.writePolicy(policy), this.writeState(state)])
  }
}

export const trackedWallets = new TrackedWalletManager()
