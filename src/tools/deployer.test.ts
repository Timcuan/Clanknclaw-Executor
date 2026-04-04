import { describe, test, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { rm } from 'node:fs/promises'
import { buildRewardRecipients } from './deployer.js'

describe('buildRewardRecipients', () => {
  const ourWallet = '0x1111111111111111111111111111111111111111' as `0x${string}`
  const otherWallet = '0x2222222222222222222222222222222222222222' as `0x${string}`

  test('returns single entry when feeRecipient equals ourWallet', () => {
    const result = buildRewardRecipients(ourWallet, ourWallet)
    expect(result).toHaveLength(1)
    expect(result[0]!.admin).toBe(ourWallet)
    expect(result[0]!.recipient).toBe(ourWallet)
    expect(result[0]!.bps).toBe(10000)
    expect(result[0]!.token).toBe('Both')
  })

  test('returns single entry when feeRecipient differs — no 1bps split', () => {
    const result = buildRewardRecipients(ourWallet, otherWallet)
    expect(result).toHaveLength(1)
    expect(result[0]!.admin).toBe(ourWallet)
    expect(result[0]!.recipient).toBe(otherWallet)
    expect(result[0]!.bps).toBe(10000)
  })
})

const mockPinataFileResponse = { IpfsHash: 'QmImageHash123', PinSize: 1000, Timestamp: '...' }
const mockPinataJsonResponse = { IpfsHash: 'QmMetaHash456', PinSize: 500, Timestamp: '...' }

describe('Pinata', () => {
  beforeEach(() => {
    process.env['PINATA_JWT'] = 'test-jwt'
    vi.stubGlobal(
      'fetch',
      vi.fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }), arrayBuffer: async () => new ArrayBuffer(8) }) // image fetch
        .mockResolvedValueOnce({ ok: true, json: async () => mockPinataFileResponse }) // pinata upload image
        .mockResolvedValueOnce({ ok: true, json: async () => mockPinataJsonResponse }), // pinata upload json
    )
  })

  afterEach(() => vi.unstubAllGlobals())

  it('uploadTokenAssets returns valid ipfs:// URIs', async () => {
    const { uploadTokenAssets } = await import('./deployer.js')
    const result = await uploadTokenAssets({
      name: 'Test Token',
      symbol: 'TEST',
      description: 'A test token',
      imageUrl: 'https://example.com/image.png',
    })
    expect(result.imageUri).toBe('ipfs://QmImageHash123')
    expect(result.metadataUri).toBe('ipfs://QmMetaHash456')
  })
})

describe('uploadTokenAssets retry', () => {
  it('throws after 3 failed Pinata attempts', async () => {
    process.env['PINATA_JWT'] = 'test-jwt'
    vi.stubGlobal(
      'fetch',
      vi.fn()
        .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }) // image fetch ok
        .mockResolvedValue({ ok: false, status: 500 }), // all pinata calls fail
    )
    const { uploadTokenAssets } = await import('./deployer.js')
    await expect(
      uploadTokenAssets({ name: 'T', symbol: 'T', description: 'T', imageUrl: 'https://x.com/img.png' }),
    ).rejects.toThrow(/Pinata upload failed/)
    vi.unstubAllGlobals()
  })

  it('throws when Pinata returns success without IpfsHash', async () => {
    process.env['PINATA_JWT'] = 'test-jwt'
    vi.stubGlobal(
      'fetch',
      vi.fn()
        .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })
        .mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }),
    )
    const { uploadTokenAssets } = await import('./deployer.js')
    await expect(
      uploadTokenAssets({ name: 'T', symbol: 'T', description: 'T', imageUrl: 'https://x.com/img.png' }),
    ).rejects.toThrow(/IpfsHash/)
    vi.unstubAllGlobals()
  })
})

describe('buildDeployConfig', () => {
  afterEach(async () => {
    await rm('user-config.json', { force: true })
  })

  it('sets all admin fields to OUR_WALLET (reward bug prevention)', async () => {
    process.env['OUR_WALLET'] = '0x9999999999999999999999999999999999999999'
    const { buildDeployConfig } = await import('./deployer.js')

    const config = await buildDeployConfig({
      name: 'HypeToken',
      symbol: 'HYPE',
      metadataUri: 'ipfs://QmTest',
      imageUri: 'ipfs://QmImg',
    })

    const ourWallet = '0x9999999999999999999999999999999999999999'
    // All admins must be OUR_WALLET — required to call claimRewards
    for (const r of config.rewards.recipients) {
      expect(r.admin).toBe(ourWallet)
    }
    // Total bps must be 10000
    const totalBps = config.rewards.recipients.reduce((s, r) => s + r.bps, 0)
    expect(totalBps).toBe(10000)
  })

  it('tokenAdmin defaults to OUR_WALLET when no override', async () => {
    process.env['OUR_WALLET'] = '0x9999999999999999999999999999999999999999'
    const { buildDeployConfig } = await import('./deployer.js')

    const config = await buildDeployConfig({
      name: 'HypeToken',
      symbol: 'HYPE',
      metadataUri: 'ipfs://QmTest',
      imageUri: 'ipfs://QmImg',
    })

    expect(config.tokenAdmin).toBe('0x9999999999999999999999999999999999999999')
  })

  it('sends fees to feeRecipient override with OUR_WALLET as admin (single entry)', async () => {
    process.env['OUR_WALLET'] = '0x9999999999999999999999999999999999999999'
    const { saveConfig } = await import('../config.js')
    const { buildDeployConfig } = await import('./deployer.js')

    await saveConfig('walletOverrides', {
      feeRecipient: '0x1111111111111111111111111111111111111111',
    })

    const config = await buildDeployConfig({
      name: 'HypeToken',
      symbol: 'HYPE',
      metadataUri: 'ipfs://QmTest',
      imageUri: 'ipfs://QmImg',
    })

    // Single entry — fees go to feeRecipient, admin is always OUR_WALLET
    expect(config.rewards.recipients).toHaveLength(1)
    expect(config.rewards.recipients[0]!.recipient).toBe('0x1111111111111111111111111111111111111111')
    expect(config.rewards.recipients.every((recipient) => recipient.admin === '0x9999999999999999999999999999999999999999')).toBe(true)
    expect(config.rewards.recipients.reduce((sum, recipient) => sum + recipient.bps, 0)).toBe(10000)
  })

  it('uses a market-cap derived pool with matching starting tick', async () => {
    process.env['OUR_WALLET'] = '0x9999999999999999999999999999999999999999'
    const { buildDeployConfig } = await import('./deployer.js')

    const config = await buildDeployConfig({
      name: 'HypeToken',
      symbol: 'HYPE',
      metadataUri: 'ipfs://QmTest',
      imageUri: 'ipfs://QmImg',
    })

    expect(config.pool.positions).toHaveLength(1)
    expect(config.pool.positions[0]?.tickLower).toBe(config.pool.tickIfToken0IsClanker)
    expect(config.pool.positions[0]?.tickUpper).toBeGreaterThan(config.pool.tickIfToken0IsClanker)
    
    // Verify tick alignment with spacing (200)
    expect(config.pool.tickIfToken0IsClanker % 200 + 0).toBe(0)
    expect(config.pool.positions[0]!.tickLower % 200 + 0).toBe(0)
    
    // Default amount is 0n for clanker-sdk/v4
    expect(config.amount).toBe(0n)
  })
})
