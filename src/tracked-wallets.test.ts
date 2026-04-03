import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { writeFile, rm, readFile, mkdir } from 'node:fs/promises'
import { TrackedWalletManager } from './tracked-wallets.js'

const TEST_CONFIG_FILE = 'config/test-smart-wallets.json'
const TEST_STATE_FILE = 'data/test-tracked-wallet-state.json'

const testWallets = {
  wallets: [
    {
      address: '0xaaa0000000000000000000000000000000000001',
      label: 'Sol Influencer A',
      category: 'sol_influencer',
      tags: ['meme', 'solana'],
      enabled: true,
    },
    {
      address: '0xbbb0000000000000000000000000000000000002',
      label: 'Base Whale B',
      category: 'base_whale',
      tags: ['defi', 'base'],
      enabled: true,
    },
    {
      address: '0xccc0000000000000000000000000000000000003',
      label: 'BSC Whale C',
      category: 'bsc_whale',
      tags: ['meme', 'bsc'],
      enabled: true,
    },
  ],
}

const testState = {
  wallets: [
    {
      address: '0xccc0000000000000000000000000000000000003',
      lastUsed: Date.now() - 1000,
      usageCount: 5,
    },
  ],
}

describe('TrackedWalletManager', () => {
  beforeEach(async () => {
    await mkdir('config', { recursive: true })
    await mkdir('data', { recursive: true })
    await writeFile(TEST_CONFIG_FILE, JSON.stringify(testWallets))
    await writeFile(TEST_STATE_FILE, JSON.stringify(testState))
  })

  afterEach(async () => {
    await rm(TEST_CONFIG_FILE, { force: true })
    await rm(TEST_STATE_FILE, { force: true })
  })

  it('listAll returns all wallets', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    const wallets = await mgr.listAll()
    expect(wallets).toHaveLength(3)
  })

  it('listAll merges usage state onto repo-managed wallet policy', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    const wallets = await mgr.listAll()
    const recent = wallets.find((wallet) => wallet.address === '0xccc0000000000000000000000000000000000003')
    expect(recent?.usageCount).toBe(5)
    expect(recent?.lastUsed).toBeGreaterThan(0)
  })

  it('selectWallet prefers unused wallets with matching tags', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    const wallet = await mgr.selectWallet({ preferredTags: ['meme'], excludeRecentHours: 0 })
    expect(wallet).not.toBeNull()
    expect(wallet?.tags).toContain('meme')
  })

  it('selectWallet avoids recently used when excludeRecentHours > 0', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    // 0xccc was used 1 second ago — should be excluded with 1h window
    const wallet = await mgr.selectWallet({ preferredTags: ['meme'], excludeRecentHours: 1 })
    expect(wallet?.address.toLowerCase()).not.toBe('0xccc0000000000000000000000000000000000003')
  })

  it('markUsed updates lastUsed and usageCount', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    await mgr.markUsed('0xaaa0000000000000000000000000000000000001')
    const wallets = await mgr.listAll()
    const wallet = wallets.find((w) => w.label === 'Sol Influencer A')
    expect(wallet?.usageCount).toBe(1)
    expect(wallet?.lastUsed).toBeGreaterThan(0)
  })

  it('getPoolSize returns count', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    expect(await mgr.getPoolSize()).toBe(3)
  })

  it('returns empty data safely when wallet file is missing', async () => {
    await rm(TEST_CONFIG_FILE, { force: true })
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    await expect(mgr.listAll()).resolves.toEqual([])
    await expect(mgr.selectWallet()).resolves.toBeNull()
  })

  it('addWallet writes to the repo-managed smart-wallet policy file', async () => {
    const mgr = new TrackedWalletManager(TEST_CONFIG_FILE, TEST_STATE_FILE)
    await mgr.addWallet({
      address: '0xddd0000000000000000000000000000000000004',
      label: 'New Wallet',
      category: 'known_deployer',
      tags: ['launch'],
      lastUsed: 0,
      usageCount: 0,
    })

    const raw = await readFile(TEST_CONFIG_FILE, 'utf-8')
    const parsed = JSON.parse(raw) as { wallets: Array<{ address: string }> }
    expect(parsed.wallets.some((wallet) => wallet.address === '0xddd0000000000000000000000000000000000004')).toBe(true)
  })
})
