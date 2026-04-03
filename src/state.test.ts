import { describe, it, expect, beforeEach, afterEach } from 'vitest'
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
