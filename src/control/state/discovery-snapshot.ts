import { buildBaseFlowPayload, buildCandidateBoard, buildCopycatBoard } from '../../tools/candidate-board.js'

export interface DiscoverySnapshot {
  base: {
    factories: string[]
    laneSummary: {
      newPair: number
      volumeBurst: number
      smartWalletIn: number
      xTagged: number
    }
    topSymbols: string[]
    topCandidates: Array<{
      chain: 'base'
      address: string
      symbol: string
      urgency: string
      score: number
      context: string
      source: string
      verdict: string
      deployable: boolean
      description: string | undefined
      imageUrl: string | undefined
    }>
  }
  crosschain: {
    topSymbols: string[]
    topCandidates: Array<{
      address: string
      symbol: string
      chain: string
      urgency: string
      score: number
      source: string
      verdict: string
      deployable: boolean
      description: string | undefined
      imageUrl: string | undefined
    }>
  }
  copycat: {
    topSymbols: string[]
    topCandidates: Array<{
      address: string
      symbol: string
      chain: string
      score: number
      rationale: string
      source: string
      verdict: string
      deployable: boolean
      description: string | undefined
      imageUrl: string | undefined
    }>
  }
}

export async function buildDiscoverySnapshot(): Promise<DiscoverySnapshot> {
  const [baseFlow, crosschain, copycat] = await Promise.all([
    buildBaseFlowPayload(),
    buildCandidateBoard(['sol', 'bsc']),
    buildCopycatBoard(['sol', 'bsc']),
  ])

  return {
    base: {
      factories: baseFlow.factories,
      laneSummary: baseFlow.laneSummary,
      topSymbols: baseFlow.candidates.slice(0, 3).map((candidate) => candidate.symbol),
      topCandidates: baseFlow.candidates.slice(0, 3).map((candidate) => ({
        chain: 'base' as const,
        address: candidate.address,
        symbol: candidate.symbol,
        urgency: candidate.deployUrgency ?? 'unknown',
        score: candidate.signalScore ?? 0,
        context: candidate.xSignalSource ?? candidate.baseFactory ?? 'base',
        source: candidate.source,
        verdict: candidate.selectionVerdict ?? 'watch',
        deployable: candidate.deployable !== false,
        description: candidate.description,
        imageUrl: candidate.imageUrl,
      })),
    },
    crosschain: {
      topSymbols: crosschain
        .filter((candidate) => candidate.chain !== 'base')
        .slice(0, 3)
        .map((candidate) => candidate.symbol),
      topCandidates: crosschain
        .filter((candidate) => candidate.chain !== 'base')
        .slice(0, 3)
        .map((candidate) => ({
          address: candidate.address,
          symbol: candidate.symbol,
          chain: candidate.chain,
          urgency: candidate.deployUrgency ?? 'unknown',
          score: candidate.signalScore ?? 0,
          source: candidate.source,
          verdict: candidate.selectionVerdict ?? 'watch',
          deployable: candidate.deployable !== false,
          description: candidate.description,
          imageUrl: candidate.imageUrl,
        })),
    },
    copycat: {
      topSymbols: copycat.slice(0, 3).map((candidate) => candidate.symbol),
      topCandidates: copycat.slice(0, 3).map((candidate) => ({
        address: candidate.address,
        symbol: candidate.symbol,
        chain: candidate.chain,
        score: candidate.signalScore ?? 0,
        rationale: candidate.copycatRationale ?? '',
        source: candidate.source,
        verdict: candidate.selectionVerdict ?? 'watch',
        deployable: candidate.deployable !== false,
        description: candidate.description,
        imageUrl: candidate.imageUrl,
      })),
    },
  }
}
