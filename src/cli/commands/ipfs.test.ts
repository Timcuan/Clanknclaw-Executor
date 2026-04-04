import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockState, mockDeployer } = vi.hoisted(() => ({
  mockState: {
    listTokens: vi.fn(),
    updateToken: vi.fn(),
  },
  mockDeployer: {
    unpinFromPinata: vi.fn(),
  },
}))

vi.mock('../../state.js', () => ({
  state: mockState,
}))

vi.mock('../../tools/deployer.js', () => ({
  unpinFromPinata: mockDeployer.unpinFromPinata,
}))

describe('ipfsStatusCli', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('counts active tokens and dead tokens with pinned assets', async () => {
    mockState.listTokens.mockImplementation(async (status?: string) => {
      if (status === 'active') return [
        { symbol: 'PEPE', status: 'active', ipfs: { imageCid: 'Qm1', metadataCid: 'Qm2' } },
      ]
      if (status === 'dead') return [
        { symbol: 'DOGE', status: 'dead', ipfs: { imageCid: 'Qm3', metadataCid: 'Qm4' } },
        { symbol: 'SHIB', status: 'dead', ipfs: { imageCid: 'Qm5', metadataCid: 'Qm6', unpinnedAt: '2026-01-01' } },
      ]
      return []
    })

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { ipfsStatusCli } = await import('./ipfs.js')
    await ipfsStatusCli()

    const output = consoleSpy.mock.calls.flat().join('\n')
    expect(output).toContain('Active tokens:  1')
    expect(output).toContain('Dead + pinned:  1')
    consoleSpy.mockRestore()
  })
})

describe('ipfsCleanupCli', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('unpins dead tokens without unpinnedAt and updates state', async () => {
    mockDeployer.unpinFromPinata.mockResolvedValue(undefined)
    mockState.listTokens.mockResolvedValue([
      { address: '0x1', symbol: 'DOGE', status: 'dead', ipfs: { imageCid: 'Qm3', metadataCid: 'Qm4' } },
    ])

    const { ipfsCleanupCli } = await import('./ipfs.js')
    await ipfsCleanupCli()

    expect(mockDeployer.unpinFromPinata).toHaveBeenCalledWith('Qm3')
    expect(mockDeployer.unpinFromPinata).toHaveBeenCalledWith('Qm4')
    expect(mockState.updateToken).toHaveBeenCalledWith('0x1', expect.objectContaining({
      ipfs: expect.objectContaining({ unpinnedAt: expect.any(String) }),
    }))
  })
})
