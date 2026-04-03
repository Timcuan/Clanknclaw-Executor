import { describe, it, test, expect, beforeEach, afterEach } from 'vitest'
import { writeFile, rm } from 'node:fs/promises'
import { StateManager } from './state.js'
import type { DeployedToken } from './types.js'

const TEST_FILE = 'data/test-state.json'

const mockToken: DeployedToken = {
  address: '0x1234567890123456789012345678901234567890',
  name: 'Test Token',
  symbol: 'TEST',
  chainId: 8453,
  deployedAt: 1000000,
  txHash: '0xabcdef',
  tokenAdmin: '0xaaaa000000000000000000000000000000000000',
  trackedWalletLabel: 'Test Whale',
  sourceChain: 'solana',
  sourceTokenAddress: 'solana_addr',
  sourceTokenSymbol: 'ORIG',
  triggerSignal: 'gmgn_volume_spike',
  status: 'active',
  totalFeesClaimedETH: 0,
  lastChecked: 1000000,
  volume24h: 0,
  snapshotHistory: [],
}

describe('StateManager', () => {
  let state: StateManager

  beforeEach(async () => {
    await writeFile(TEST_FILE, JSON.stringify({ deployedTokens: [] }))
    state = new StateManager(TEST_FILE)
  })

  afterEach(async () => {
    await rm(TEST_FILE, { force: true })
  })

  it('addToken persists and listTokens retrieves', async () => {
    await state.addToken(mockToken)
    const tokens = await state.listTokens()
    expect(tokens).toHaveLength(1)
    expect(tokens[0]?.symbol).toBe('TEST')
  })

  it('getToken retrieves by address (case insensitive)', async () => {
    await state.addToken(mockToken)
    const token = await state.getToken(mockToken.address.toUpperCase() as `0x${string}`)
    expect(token?.name).toBe('Test Token')
  })

  it('updateToken patches fields without overwriting others', async () => {
    await state.addToken(mockToken)
    await state.updateToken(mockToken.address, { status: 'dead', volume24h: 0 })
    const token = await state.getToken(mockToken.address)
    expect(token?.status).toBe('dead')
    expect(token?.name).toBe('Test Token')
  })

  it('isDeployed returns true for known sourceSymbol+chain', async () => {
    await state.addToken(mockToken)
    expect(await state.isDeployed('ORIG', 'solana')).toBe(true)
  })

  it('isDeployed returns false for unknown', async () => {
    expect(await state.isDeployed('UNKNOWN', 'solana')).toBe(false)
  })

  it('listTokens filters by status', async () => {
    await state.addToken(mockToken)
    await state.addToken({ ...mockToken, address: '0x2222222222222222222222222222222222222222', status: 'dead' })
    const active = await state.listTokens('active')
    expect(active).toHaveLength(1)
    expect(active[0]?.status).toBe('active')
  })

  it('returns empty list when state file is missing', async () => {
    await rm(TEST_FILE, { force: true })
    await expect(state.listTokens()).resolves.toEqual([])
  })
})

describe('StateManager write mutex', () => {
  test('concurrent addToken calls do not lose data', async () => {
    // Use a unique temp file per test run to avoid cross-test pollution
    const tmpFile = `data/state-mutex-test-${Date.now()}.json`
    const mgr = new StateManager(tmpFile)
    const makeToken = (sym: string, addr: string): DeployedToken => ({
      address: addr as `0x${string}`,
      name: sym,
      symbol: sym,
      chainId: 8453,
      deployedAt: Date.now(),
      txHash: '0x1' as `0x${string}`,
      tokenAdmin: '0x0' as `0x${string}`,
      trackedWalletLabel: 'test',
      sourceChain: 'solana',
      sourceTokenAddress: '0x0',
      sourceTokenSymbol: sym,
      triggerSignal: 'test',
      status: 'active',
      totalFeesClaimedETH: 0,
      lastChecked: Date.now(),
      volume24h: 0,
      snapshotHistory: [],
    })
    await Promise.all([
      mgr.addToken(makeToken('A', '0xaaa')),
      mgr.addToken(makeToken('B', '0xbbb')),
      mgr.addToken(makeToken('C', '0xccc')),
    ])
    const tokens = await mgr.listTokens()
    expect(tokens).toHaveLength(3)
    // Cleanup
    const fs = await import('node:fs/promises')
    await fs.unlink(tmpFile).catch(() => {})
  })
})

describe('StateManager.isDeployedRecently', () => {
  it('returns blocked when same symbol deployed within window', async () => {
    const tmpFile = `data/state-recent-test-${Date.now()}.json`
    const mgr = new StateManager(tmpFile)
    const recentDeployedAt = Date.now() - 3 * 24 * 60 * 60 * 1000  // 3 days ago
    await mgr.addToken({
      address: '0xaaa' as `0x${string}`,
      symbol: 'PEPE', name: 'Pepe', chainId: 8453,
      deployedAt: recentDeployedAt,
      txHash: '0x1' as `0x${string}`,
      tokenAdmin: '0x0' as `0x${string}`,
      trackedWalletLabel: 'test',
      sourceChain: 'solana',
      sourceTokenAddress: '0x0', sourceTokenSymbol: 'PEPE',
      triggerSignal: 'test', status: 'active',
      totalFeesClaimedETH: 0, lastChecked: Date.now(), volume24h: 0,
      snapshotHistory: [],
    })
    const result = await mgr.isDeployedRecently('PEPE', 7)
    expect(result.blocked).toBe(true)
    expect(result.unblocksAt).toBeDefined()
    await import('node:fs/promises').then(fs => fs.unlink(tmpFile).catch(() => {}))
  })

  it('returns not blocked when outside window', async () => {
    const tmpFile = `data/state-recent-test2-${Date.now()}.json`
    const mgr = new StateManager(tmpFile)
    await mgr.addToken({
      address: '0xaaa' as `0x${string}`,
      symbol: 'PEPE', name: 'Pepe', chainId: 8453,
      deployedAt: Date.now() - 10 * 24 * 60 * 60 * 1000,  // 10 days ago
      txHash: '0x1' as `0x${string}`,
      tokenAdmin: '0x0' as `0x${string}`,
      trackedWalletLabel: 'test',
      sourceChain: 'bsc',
      sourceTokenAddress: '0x0', sourceTokenSymbol: 'PEPE',
      triggerSignal: 'test', status: 'active',
      totalFeesClaimedETH: 0, lastChecked: Date.now(), volume24h: 0,
      snapshotHistory: [],
    })
    const result = await mgr.isDeployedRecently('PEPE', 7)
    expect(result.blocked).toBe(false)
    await import('node:fs/promises').then(fs => fs.unlink(tmpFile).catch(() => {}))
  })

  it('is case-insensitive for symbol matching', async () => {
    const tmpFile = `data/state-recent-test3-${Date.now()}.json`
    const mgr = new StateManager(tmpFile)
    await mgr.addToken({
      address: '0xaaa' as `0x${string}`,
      symbol: 'PEPE', name: 'Pepe', chainId: 8453,
      deployedAt: Date.now() - 1 * 24 * 60 * 60 * 1000,
      txHash: '0x1' as `0x${string}`,
      tokenAdmin: '0x0' as `0x${string}`,
      trackedWalletLabel: 'test',
      sourceChain: 'solana',
      sourceTokenAddress: '0x0', sourceTokenSymbol: 'pepe',
      triggerSignal: 'test', status: 'active',
      totalFeesClaimedETH: 0, lastChecked: Date.now(), volume24h: 0,
      snapshotHistory: [],
    })
    const result = await mgr.isDeployedRecently('pepe', 7)
    expect(result.blocked).toBe(true)
    await import('node:fs/promises').then(fs => fs.unlink(tmpFile).catch(() => {}))
  })
})
