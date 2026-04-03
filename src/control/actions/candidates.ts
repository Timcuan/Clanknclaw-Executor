import { readFile, writeFile } from 'node:fs/promises'
import { buildBaseFlowPayload, buildCandidateBoard, buildCopycatBoard } from '../../tools/candidate-board.js'
import { resolveTokenMetadata } from '../../metadata-resolver.js'
import { trackedWallets } from '../../tracked-wallets.js'
import { executeTool } from '../../tools/executor.js'
import { getCanonicalOurWallet } from '../../wallet.js'
import { state } from '../../state.js'
import { operatorDecisions, type OperatorDecision } from '../../operator-decisions.js'
import type { SystemSnapshot } from '../state/system-snapshot.js'
import type { FocusKey } from '../../tui/focus.js'
import type { TrendingToken } from '../../types.js'

type CandidateActionResult = {
  ok: boolean
  summary: string
  candidate: {
    symbol: string
    address: string
    chain: string
  }
}

function parseFocusKey(focusKey: FocusKey | null | undefined): { lane: 'base' | 'crosschain' | 'copycat'; index: number } {
  if (!focusKey) throw new Error('No focused candidate selected')
  const [lane, rawIndex] = focusKey.split(':')
  const index = Number(rawIndex)
  if ((lane !== 'base' && lane !== 'crosschain' && lane !== 'copycat') || !Number.isInteger(index) || index < 0) {
    throw new Error(`Invalid focus key: ${focusKey}`)
  }
  return { lane, index }
}

function getExpectedFocusedSymbol(snapshot: SystemSnapshot, focusKey: FocusKey): string | null {
  const { lane, index } = parseFocusKey(focusKey)
  if (lane === 'base') return snapshot.discovery.base.topCandidates[index]?.symbol ?? null
  if (lane === 'crosschain') return snapshot.discovery.crosschain.topCandidates[index]?.symbol ?? null
  return snapshot.discovery.copycat.topCandidates[index]?.symbol ?? null
}

async function resolveFocusedCandidate(snapshot: SystemSnapshot, focusKey: FocusKey): Promise<TrendingToken> {
  const expectedSymbol = getExpectedFocusedSymbol(snapshot, focusKey)
  if (!expectedSymbol) throw new Error(`Focused candidate is no longer available: ${focusKey}`)

  const { lane, index } = parseFocusKey(focusKey)
  let candidate: TrendingToken | undefined

  if (lane === 'base') {
    const payload = await buildBaseFlowPayload()
    candidate = payload.candidates[index]
  } else if (lane === 'crosschain') {
    candidate = (await buildCandidateBoard(['sol', 'bsc']))
      .filter((entry) => entry.chain !== 'base')[index]
  } else {
    candidate = (await buildCopycatBoard(['sol', 'bsc']))[index]
  }

  if (!candidate) throw new Error(`Focused candidate not found for ${focusKey}`)
  if (candidate.symbol !== expectedSymbol) {
    throw new Error(`Focused candidate changed from ${expectedSymbol} to ${candidate.symbol}. Refresh and retry.`)
  }
  return candidate
}

async function readBlacklist(): Promise<string[]> {
  try {
    const raw = await readFile('data/token-blacklist.json', 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []
  } catch {
    return []
  }
}

export async function blacklistFocusedCandidateAction(snapshot: SystemSnapshot, focusKey: FocusKey): Promise<CandidateActionResult> {
  const candidate = await resolveFocusedCandidate(snapshot, focusKey)
  const blacklist = await readBlacklist()
  const normalized = candidate.address.toLowerCase()
  const next = blacklist.includes(normalized) ? blacklist : [...blacklist, normalized]
  await writeFile('data/token-blacklist.json', JSON.stringify(next, null, 2))
  return {
    ok: true,
    summary: `blacklisted ${candidate.symbol} (${candidate.chain})`,
    candidate: {
      symbol: candidate.symbol,
      address: candidate.address,
      chain: candidate.chain,
    },
  }
}

export async function deployFocusedCandidateAction(snapshot: SystemSnapshot, focusKey: FocusKey): Promise<CandidateActionResult> {
  const candidate = await resolveFocusedCandidate(snapshot, focusKey)
  if (candidate.chain === 'base') {
    throw new Error('Base-native focused candidates cannot be deployed through cross-chain replication')
  }
  if (await state.isBlacklisted(candidate.address)) {
    throw new Error(`Candidate is blacklisted: ${candidate.symbol}`)
  }
  if (await state.isDeployed(candidate.symbol, candidate.chain)) {
    throw new Error(`Candidate already deployed recently: ${candidate.symbol} on ${candidate.chain}`)
  }

  const [wallet, resolvedMetadata] = await Promise.all([
    trackedWallets.selectWallet({
      ...(candidate.recommendedWalletTags ? { preferredTags: candidate.recommendedWalletTags } : {}),
      excludeRecentHours: 48,
    }),
    resolveTokenMetadata(candidate.address, candidate.chain),
  ])

  const fallbackWallet = getCanonicalOurWallet()
  const trackedWalletAddress = wallet?.address ?? fallbackWallet
  const trackedWalletLabel = wallet?.label ?? 'operator'

  const name = resolvedMetadata?.name || candidate.name
  const symbol = resolvedMetadata?.symbol || candidate.symbol
  const description = resolvedMetadata?.description || candidate.description || `${name} mirror on Base`
  const imageUrl = resolvedMetadata?.imageUrl || candidate.imageUrl
  const socialLinks = resolvedMetadata?.socialLinks || candidate.socialLinks

  await executeTool('deploy_token', {
    name,
    symbol,
    ...(imageUrl ? { imageUrl } : {}),
    description,
    trackedWalletAddress,
    trackedWalletLabel,
    sourceTokenAddress: candidate.address,
    sourceTokenSymbol: candidate.symbol,
    sourceChain: candidate.chain,
    triggerSignal: focusKey.startsWith('copycat:') ? 'operator_focus_copycat' : 'operator_focus_crosschain',
    ...(socialLinks ? { socialLinks } : {}),
    aiContext: {
      focusKey,
      selectionVerdict: candidate.selectionVerdict ?? 'watch',
      signalScore: String(candidate.signalScore ?? 0),
    },
  })

  return {
    ok: true,
    summary: `deployed ${symbol} from ${candidate.chain}`,
    candidate: {
      symbol,
      address: candidate.address,
      chain: candidate.chain,
    },
  }
}

export async function recordFocusedCandidateDecisionAction(
  snapshot: SystemSnapshot,
  focusKey: FocusKey,
  decision: OperatorDecision,
): Promise<CandidateActionResult> {
  const candidate = await resolveFocusedCandidate(snapshot, focusKey)
  await operatorDecisions.record({
    decision,
    focusKey,
    lane: parseFocusKey(focusKey).lane,
    symbol: candidate.symbol,
    address: candidate.address,
    chain: candidate.chain,
    summary: `${decision} ${candidate.symbol} on ${candidate.chain} from ${focusKey}`,
  })
  return {
    ok: true,
    summary: `${decision}d ${candidate.symbol} (${candidate.chain})`,
    candidate: {
      symbol: candidate.symbol,
      address: candidate.address,
      chain: candidate.chain,
    },
  }
}
