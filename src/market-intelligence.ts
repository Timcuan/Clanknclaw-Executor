import { lessons } from './lessons.js'
import { state } from './state.js'
import type { MarketIntelligence, MetaInsight, MetaTrend } from './types.js'
import { intelligenceHistory } from './intelligence-history.js'
import { buildNarrativeClusters } from './narrative-intelligence.js'

const GENERIC_TAG_PENALTY: Record<string, number> = {
  deployers: 20,
  narrative: 18,
  community: 14,
}

function inferMetaTags(text: string): string[] {
  const lower = text.toLowerCase()
  const tags = new Set<string>()
  if (lower.includes('ai')) tags.add('ai')
  if (lower.includes('infra') || lower.includes('infrastructure') || lower.includes('tooling')) tags.add('infrastructure')
  if (lower.includes('cto') || lower.includes('community takeover')) tags.add('cto')
  if (lower.includes('narrative')) tags.add('narrative')
  if (lower.includes('community')) tags.add('community')
  if (lower.includes('base')) tags.add('base')
  if (lower.includes('sol')) tags.add('solana')
  if (lower.includes('bsc') || lower.includes('bnb')) tags.add('bsc')
  if (lower.includes('meme') || lower.includes('pepe') || lower.includes('dog') || lower.includes('cat')) {
    tags.add('meme')
  }
  if (lower.includes('stable')) tags.add('stablecoin')
  if (lower.includes('deployer') || lower.includes('deploy')) tags.add('deployers')
  return Array.from(tags)
}

function getTrend(activeDeploys: number, profitableLessons: number, deadLessons: number): MetaTrend {
  if (activeDeploys > 0 && profitableLessons >= deadLessons) return 'hot'
  if (profitableLessons > deadLessons) return 'rising'
  return 'cooling'
}

function buildThesis(insight: MetaInsight): string {
  const label = insight.tag === 'cto'
    ? 'community-takeover setups'
    : insight.tag === 'ai'
      ? 'AI narratives'
      : insight.tag === 'infrastructure'
        ? 'infrastructure tokens'
        : `${insight.tag} deploy setups`
  if (insight.trend === 'hot') {
    return `${label} are still working; prioritize fast deploy entries with current momentum and clear narrative fit.`
  }
  if (insight.trend === 'rising') {
    return `${label} are building early signal; watch for explicit deploy chatter, community pickup, and short-term flow confirmation.`
  }
  return `${label} are weakening; require stricter confirmation before deploying.`
}

function buildOperatorConfidence(metaBoard: MetaInsight[]): MarketIntelligence['operatorConfidence'] {
  const top = metaBoard.slice(0, 3)
  const positive = top.reduce((sum, insight) => sum + insight.profitableLessons + insight.activeDeploys, 0)
  const negative = top.reduce((sum, insight) => sum + insight.deadLessons, 0)
  const feeSupport = top.reduce((sum, insight) => sum + insight.totalFeesETH, 0)
  // Cold start (no history): start balanced not defensive — we haven't lost money yet
  if (positive === 0 && negative === 0 && feeSupport === 0) {
    return {
      mode: 'balanced',
      score: 50,
      rationale: 'No deployment history yet — starting balanced. Screen aggressively and deploy on clear signals.',
    }
  }
  const rawScore = Math.max(0, Math.min(100, positive * 14 + feeSupport * 20 - negative * 18 + 45))
  if (rawScore >= 70) {
    return {
      mode: 'aggressive',
      score: Math.round(rawScore),
      rationale: 'Top meta clusters still have active deploys, profitable lessons, and fee support.',
    }
  }
  if (rawScore >= 45) {
    return {
      mode: 'balanced',
      score: Math.round(rawScore),
      rationale: 'Signal quality is mixed; keep screening active but require cleaner confirmation before deploying.',
    }
  }
  return {
    mode: 'defensive',
    score: Math.round(rawScore),
    rationale: 'Recent meta quality is deteriorating; reduce aggression and wait for explicit social or cross-source confirmation.',
  }
}

export async function buildMarketIntelligence(): Promise<MarketIntelligence> {
  const [recentLessons, deployedTokens] = await Promise.all([
    lessons.getRecent(12),
    state.listTokens(),
  ])
  const { narrativeClusters, triggerPhrases } = buildNarrativeClusters(recentLessons, deployedTokens)

  const lessonTagCounts = new Map<string, number>()
  const profitableCounts = new Map<string, number>()
  const deadCounts = new Map<string, number>()
  for (const lesson of recentLessons) {
    const tags = inferMetaTags(lesson.content)
    for (const tag of tags) {
      lessonTagCounts.set(tag, (lessonTagCounts.get(tag) ?? 0) + 1)
      if (lesson.outcome === 'profitable') {
        profitableCounts.set(tag, (profitableCounts.get(tag) ?? 0) + 1)
      }
      if (lesson.outcome === 'dead') {
        deadCounts.set(tag, (deadCounts.get(tag) ?? 0) + 1)
      }
    }
  }

  const tokenTagCounts = new Map<string, number>()
  const tokenActiveCounts = new Map<string, number>()
  const tokenFeeCounts = new Map<string, number>()
  for (const token of deployedTokens) {
    for (const tag of inferMetaTags(`${token.name} ${token.symbol} ${token.triggerSignal}`)) {
      tokenTagCounts.set(tag, (tokenTagCounts.get(tag) ?? 0) + 1)
      if (token.status === 'active') {
        tokenActiveCounts.set(tag, (tokenActiveCounts.get(tag) ?? 0) + 1)
      }
      tokenFeeCounts.set(tag, (tokenFeeCounts.get(tag) ?? 0) + token.totalFeesClaimedETH)
    }
  }

  const allTags = new Set<string>([
    ...lessonTagCounts.keys(),
    ...tokenTagCounts.keys(),
  ])

  const metaBoard = Array.from(allTags)
    .map((tag) => {
      const sampleSize = (lessonTagCounts.get(tag) ?? 0) + (tokenTagCounts.get(tag) ?? 0)
      const activeDeploys = tokenActiveCounts.get(tag) ?? 0
      const profitableLessons = profitableCounts.get(tag) ?? 0
      const deadLessons = deadCounts.get(tag) ?? 0
      const totalFeesETH = tokenFeeCounts.get(tag) ?? 0
      const score =
        activeDeploys * 40 +
        profitableLessons * 30 +
        totalFeesETH * 100 -
        deadLessons * 25 +
        (lessonTagCounts.get(tag) ?? 0) * 10 -
        (GENERIC_TAG_PENALTY[tag] ?? 0)
      const trend = getTrend(activeDeploys, profitableLessons, deadLessons)
      const insight: MetaInsight = {
        tag,
        score,
        trend,
        sampleSize,
        activeDeploys,
        profitableLessons,
        deadLessons,
        totalFeesETH: Number(totalFeesETH.toFixed(6)),
        thesis: '',
      }
      insight.thesis = buildThesis(insight)
      return insight
    })
    .sort((a, b) => b.score - a.score)

  const currentMeta = metaBoard
    .filter((insight) => insight.activeDeploys > 0 || insight.profitableLessons > 0)
    .slice(0, 4)
    .map((insight) => insight.tag)

  const emergingMeta = metaBoard
    .filter((insight) => !currentMeta.includes(insight.tag) && insight.profitableLessons >= insight.deadLessons)
    .slice(0, 4)
    .map((insight) => insight.tag)

  const priorityFocus = metaBoard
    .filter((insight) => insight.trend !== 'cooling')
    .slice(0, 3)
    .map((insight) => `${insight.tag}: ${insight.thesis}`)

  const avoidTags = metaBoard
    .filter((insight) => insight.deadLessons > insight.profitableLessons || insight.trend === 'cooling')
    .slice(0, 3)
    .map((insight) => insight.tag)

  if (!avoidTags.includes('bsc')) {
    const bscInsight = metaBoard.find((insight) => insight.tag === 'bsc' && (insight.deadLessons > 0 || insight.trend === 'cooling'))
    if (bscInsight) avoidTags.push('bsc')
  }

  const nextWaveHypotheses = metaBoard
    .filter((insight) => insight.trend !== 'cooling')
    .sort((a, b) => {
      const aSpecific = GENERIC_TAG_PENALTY[a.tag] ?? 0
      const bSpecific = GENERIC_TAG_PENALTY[b.tag] ?? 0
      if (aSpecific !== bSpecific) return aSpecific - bSpecific
      return b.score - a.score
    })
    .slice(0, 3)
    .map((insight) => `${insight.tag} looks early; ${insight.thesis}`)

  const lessonSignals = recentLessons
    .slice(0, 5)
    .map((lesson) => lesson.content)

  const intelligence = {
    currentMeta,
    emergingMeta,
    nextWaveHypotheses,
    lessonSignals,
    priorityFocus,
    avoidTags,
    metaBoard,
    narrativeClusters,
    triggerPhrases,
    operatorConfidence: buildOperatorConfidence(metaBoard),
  }
  await intelligenceHistory.recordSnapshotIfNeeded(intelligence)
  return intelligence
}
