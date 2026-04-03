import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockBuildBaseFlowPayload,
  mockBuildCandidateBoard,
  mockBuildCopycatBoard,
} = vi.hoisted(() => ({
  mockBuildBaseFlowPayload: vi.fn().mockResolvedValue({
    generatedAt: 1,
    factories: ['bankr', 'clanker'],
    laneSummary: { newPair: 2, volumeBurst: 1, smartWalletIn: 1, xTagged: 1 },
    candidates: [
      { address: '0x1111111111111111111111111111111111111111', symbol: 'BNKR', signalScore: 95, deployUrgency: 'immediate', baseFactory: 'bankr', xSignalSource: 'bankr', source: 'base', selectionVerdict: 'front-run', deployable: true },
      { address: '0x2222222222222222222222222222222222222222', symbol: 'CLAW', signalScore: 80, deployUrgency: 'review', baseFactory: 'clanker', source: 'base', selectionVerdict: 'watch', deployable: true },
    ],
  }),
  mockBuildCandidateBoard: vi.fn().mockResolvedValue([
    { address: 'So11111111111111111111111111111111111111111', symbol: 'SOLA', chain: 'solana', signalScore: 88, deployUrgency: 'review', source: 'gmgn', selectionVerdict: 'watch', deployable: true },
    { address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', symbol: 'BSCA', chain: 'bsc', signalScore: 77, deployUrgency: 'review', source: 'gmgn', selectionVerdict: 'watch', deployable: true },
  ]),
  mockBuildCopycatBoard: vi.fn().mockResolvedValue([
    { address: 'So22222222222222222222222222222222222222222', symbol: 'COPY', chain: 'solana', copycatReady: true, copycatRationale: 'exact image ready', signalScore: 72, source: 'gmgn', selectionVerdict: 'watch', deployable: true },
  ]),
}))

vi.mock('../../tools/candidate-board.js', () => ({
  buildBaseFlowPayload: mockBuildBaseFlowPayload,
  buildCandidateBoard: mockBuildCandidateBoard,
  buildCopycatBoard: mockBuildCopycatBoard,
}))

describe('buildDiscoverySnapshot', () => {
  beforeEach(() => {
    mockBuildBaseFlowPayload.mockClear()
    mockBuildCandidateBoard.mockClear()
    mockBuildCopycatBoard.mockClear()
  })

  it('builds compact lane summaries for base, cross-chain, and copycat views', async () => {
    const { buildDiscoverySnapshot } = await import('./discovery-snapshot.js')

    const result = await buildDiscoverySnapshot()

    expect(result).toEqual({
      base: expect.objectContaining({
        factories: ['bankr', 'clanker'],
        laneSummary: expect.objectContaining({ newPair: 2 }),
        topSymbols: ['BNKR', 'CLAW'],
        topCandidates: expect.arrayContaining([
          expect.objectContaining({
            symbol: 'BNKR',
            urgency: 'immediate',
            chain: 'base',
            address: expect.any(String),
          }),
        ]),
      }),
      crosschain: expect.objectContaining({
        topSymbols: ['SOLA', 'BSCA'],
        topCandidates: expect.arrayContaining([
          expect.objectContaining({
            symbol: 'SOLA',
            chain: 'solana',
            address: expect.any(String),
            verdict: expect.any(String),
          }),
        ]),
      }),
      copycat: expect.objectContaining({
        topSymbols: ['COPY'],
        topCandidates: expect.arrayContaining([
          expect.objectContaining({
            symbol: 'COPY',
            chain: 'solana',
            address: expect.any(String),
            rationale: expect.any(String),
          }),
        ]),
      }),
    })
  })
})
