import type { SystemSnapshot } from '../control/state/system-snapshot.js'

export type FocusLane = 'base' | 'crosschain' | 'copycat'
export type FocusKey = `${FocusLane}:${number}`

export interface FocusCandidate {
  key: FocusKey
  lane: FocusLane
  address: string
  chain: string
  source: string
  verdict: string
  deployable: boolean
  symbol: string
  score: number
  urgency: string
  context: string
  rationale: string | undefined
  description: string | undefined
  imageUrl: string | undefined
}

export interface FocusCommandResult {
  ok: boolean
  summary: string
  focusKey: FocusKey | null
}

function parseFocusIndex(value: string | undefined): number | null {
  const parsed = Number(value ?? '')
  if (!Number.isInteger(parsed) || parsed <= 0) return null
  return parsed - 1
}

export function isFocusCommandInput(input: string): boolean {
  return input.trim().toLowerCase().startsWith('focus')
}

export function buildFocusCandidates(snapshot: SystemSnapshot): FocusCandidate[] {
  return [
    ...snapshot.discovery.base.topCandidates.map((candidate, index) => ({
      key: `base:${index}` as const,
      lane: 'base' as const,
      address: candidate.address,
      chain: candidate.chain,
      source: candidate.source,
      verdict: candidate.verdict,
      deployable: candidate.deployable,
      symbol: candidate.symbol,
      score: candidate.score,
      urgency: candidate.urgency,
      context: candidate.context,
      description: candidate.description,
      imageUrl: candidate.imageUrl,
      rationale: undefined,
    })),
    ...snapshot.discovery.crosschain.topCandidates.map((candidate, index) => ({
      key: `crosschain:${index}` as const,
      lane: 'crosschain' as const,
      address: candidate.address,
      chain: candidate.chain,
      source: candidate.source,
      verdict: candidate.verdict,
      deployable: candidate.deployable,
      symbol: candidate.symbol,
      score: candidate.score,
      urgency: candidate.urgency,
      context: candidate.chain,
      description: candidate.description,
      imageUrl: candidate.imageUrl,
      rationale: undefined,
    })),
    ...snapshot.discovery.copycat.topCandidates.map((candidate, index) => ({
      key: `copycat:${index}` as const,
      lane: 'copycat' as const,
      address: candidate.address,
      chain: candidate.chain,
      source: candidate.source,
      verdict: candidate.verdict,
      deployable: candidate.deployable,
      symbol: candidate.symbol,
      score: candidate.score,
      urgency: 'review',
      context: candidate.chain,
      rationale: candidate.rationale,
      description: candidate.description,
      imageUrl: candidate.imageUrl,
    })),
  ]
}

export function resolveFocusCandidate(snapshot: SystemSnapshot, focusKey?: FocusKey | null): FocusCandidate | null {
  const all = buildFocusCandidates(snapshot)
  if (all.length === 0) return null
  if (!focusKey) return all[0] ?? null
  return all.find((candidate) => candidate.key === focusKey) ?? all[0] ?? null
}

export function executeFocusCommand(input: string, snapshot: SystemSnapshot, currentFocusKey?: FocusKey | null): FocusCommandResult {
  const all = buildFocusCandidates(snapshot)
  if (all.length === 0) {
    return { ok: false, summary: 'no candidates available to focus', focusKey: null }
  }

  const parts = input.trim().split(/\s+/).filter(Boolean)
  const mode = parts[1]?.toLowerCase()
  if (!mode) {
    return { ok: false, summary: 'usage: focus next|prev|base N|crosschain N|copycat N', focusKey: currentFocusKey ?? null }
  }

  const currentIndex = Math.max(0, all.findIndex((candidate) => candidate.key === currentFocusKey))

  if (mode === 'next' || mode === 'prev') {
    const nextIndex = mode === 'next'
      ? (currentIndex + 1) % all.length
      : (currentIndex - 1 + all.length) % all.length
    const next = all[nextIndex]
    if (!next) return { ok: false, summary: 'failed to resolve next candidate', focusKey: currentFocusKey ?? null }
    return { ok: true, summary: `focus ${next.lane} #${next.key.split(':')[1] ? Number(next.key.split(':')[1]) + 1 : 1}`, focusKey: next.key }
  }

  if (mode !== 'base' && mode !== 'crosschain' && mode !== 'copycat') {
    return { ok: false, summary: 'usage: focus next|prev|base N|crosschain N|copycat N', focusKey: currentFocusKey ?? null }
  }

  const laneCandidates = all.filter((candidate) => candidate.lane === mode)
  const laneIndex = parseFocusIndex(parts[2])
  if (laneIndex === null || laneIndex >= laneCandidates.length) {
    return { ok: false, summary: `focus ${mode} requires a valid index`, focusKey: currentFocusKey ?? null }
  }
  const next = laneCandidates[laneIndex]
  if (!next) return { ok: false, summary: `focus ${mode} #${laneIndex + 1} failed`, focusKey: currentFocusKey ?? null }
  return { ok: true, summary: `focus ${mode} #${laneIndex + 1}`, focusKey: next.key }
}
