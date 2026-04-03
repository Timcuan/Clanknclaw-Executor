import type { DeployedToken, Lesson, MarketIntelligence, NarrativeCluster, TrendingToken } from './types.js'

const CLUSTER_KEYWORDS: Record<string, string[]> = {
  ai_agent_bot: ['ai', 'agent', 'bot', 'grok', 'gpt'],
  cto_revival: ['cto', 'community', 'takeover'],
  creator_coin: ['zora', 'creator', 'coin'],
  bankr_launch: ['bankr', 'bankrbot', 'deploy'],
  meme_wave: ['meme', 'pepe', 'dog', 'cat'],
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9$ ]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2)
}

function extractTickerCandidates(text: string): string[] {
  const explicit = Array.from(text.matchAll(/\$?([A-Z][A-Z0-9]{2,9})\b/g)).map((match) => match[1] ?? '')
  return Array.from(new Set(explicit.filter((value) => value.length >= 3))).slice(0, 6)
}

function getClusterScore(label: string, texts: string[]): number {
  const keywords = CLUSTER_KEYWORDS[label] ?? []
  return texts.reduce((score, text) => {
    const lower = text.toLowerCase()
    const hits = keywords.filter((keyword) => lower.includes(keyword)).length
    return score + hits
  }, 0)
}

function buildTriggerPhrases(texts: string[]): string[] {
  const phrases = new Set<string>()
  for (const text of texts) {
    const lower = text.toLowerCase()
    if (lower.includes('bankr')) phrases.add('bankr deploy')
    if (lower.includes('creator coin')) phrases.add('creator coin')
    if (lower.includes('community takeover') || lower.includes('cto')) phrases.add('community takeover')
    if (lower.includes('ai') && lower.includes('agent')) phrases.add('ai agent')
    if (lower.includes('bot')) phrases.add('bot')
  }
  return Array.from(phrases).slice(0, 8)
}

export function buildNarrativeClusters(
  lessons: Lesson[],
  tokens: DeployedToken[],
): { narrativeClusters: NarrativeCluster[]; triggerPhrases: string[] } {
  const texts = [
    ...lessons.map((lesson) => lesson.content),
    ...tokens.map((token) => `${token.name} ${token.symbol} ${token.triggerSignal}`),
  ]

  const triggerPhrases = buildTriggerPhrases(texts)
  const allTickers = Array.from(new Set(texts.flatMap(extractTickerCandidates)))

  const clusters = (Object.keys(CLUSTER_KEYWORDS) as Array<keyof typeof CLUSTER_KEYWORDS>)
    .map((label) => {
      const score = getClusterScore(label, texts)
      const symbolFamilies = (CLUSTER_KEYWORDS[label] ?? [])
        .filter((keyword) => ['grok', 'agent', 'bot', 'cto', 'zora', 'bankr', 'meme'].includes(keyword))
      const nextLikelyTickers = allTickers
        .filter((ticker) =>
          symbolFamilies.some((family) => ticker.toLowerCase().includes(family.slice(0, 3))),
        )
        .slice(0, 4)

      return {
        label: label.replaceAll('_', ' '),
        score,
        triggerPhrases: triggerPhrases.filter((phrase) => {
          const normalized = label.replaceAll('_', ' ')
          return phrase.split(' ').some((part) => normalized.includes(part))
        }),
        symbolFamilies,
        nextLikelyTickers,
      }
    })
    .filter((cluster) => cluster.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)

  return { narrativeClusters: clusters, triggerPhrases }
}

export function buildNarrativeHints(
  token: TrendingToken,
  intelligence: MarketIntelligence,
): Pick<TrendingToken, 'narrativeCluster' | 'symbolFamily' | 'nextLikelyTickers' | 'triggerQuality' | 'metaAlignmentScore' | 'frontrunStrength' | 'crowdingRisk'> {
  const tokenText = `${token.name} ${token.symbol} ${(token.themeTags ?? []).join(' ')}`.toLowerCase()
  const fallbackCluster =
    tokenText.includes('grok') || tokenText.includes('agent') || tokenText.includes('bot') || tokenText.includes('ai')
      ? { label: 'ai agent bot', score: 0, triggerPhrases: ['ai agent', 'bot'], symbolFamilies: ['grok', 'agent', 'bot'], nextLikelyTickers: ['GROK', 'AGENT', 'BOT'] }
      : tokenText.includes('bankr')
        ? { label: 'bankr launch', score: 0, triggerPhrases: ['bankr deploy'], symbolFamilies: ['bankr'], nextLikelyTickers: ['BANKR'] }
        : undefined
  const candidateClusters = fallbackCluster === undefined
    ? intelligence.narrativeClusters
    : [fallbackCluster, ...intelligence.narrativeClusters]

  const matchedCluster =
    candidateClusters
      .map((cluster) => ({
        cluster,
        familyHits: cluster.symbolFamilies.filter((family) => tokenText.includes(family)).length,
        phraseHits: cluster.triggerPhrases.filter((phrase) => tokenText.includes(phrase.replaceAll(' ', '')) || tokenText.includes(phrase)).length,
      }))
      .sort((a, b) => {
        if (b.familyHits !== a.familyHits) return b.familyHits - a.familyHits
        if (b.phraseHits !== a.phraseHits) return b.phraseHits - a.phraseHits
        return b.cluster.score - a.cluster.score
      })
      .find((entry) => entry.familyHits > 0 || entry.phraseHits > 0)?.cluster ??
    fallbackCluster ??
    intelligence.narrativeClusters[0]

  const narrativeCluster = matchedCluster?.label ?? 'general momentum'
  const symbolFamily =
    matchedCluster?.symbolFamilies.find((family) => tokenText.includes(family)) ??
    matchedCluster?.symbolFamilies[0] ??
    token.symbol.slice(0, 4)

  const metaMatches = (token.themeTags ?? []).filter((tag) => intelligence.currentMeta.includes(tag)).length
  const metaAlignmentScore = Math.min(100, 35 + metaMatches * 20 + ((token.source === 'twitter' || token.source === 'base') ? 15 : 0))
  const triggerQuality = Math.min(100, 40 + ((token.isExplicitDeploySignal ?? false) ? 35 : 0) + ((token.freshnessScore ?? 50) >= 80 ? 15 : 0))
  const frontrunStrength = Math.min(100, Math.round(triggerQuality * 0.45 + metaAlignmentScore * 0.35 + (token.baseFitScore ?? 0) * 0.2))
  const crowdingRisk = Math.min(100, ((matchedCluster?.nextLikelyTickers.length ?? 0) * 12) + ((token.copycatScore ?? 0) / 2))

  return {
    narrativeCluster,
    symbolFamily,
    nextLikelyTickers: matchedCluster?.nextLikelyTickers.slice(0, 4) ?? [],
    triggerQuality,
    metaAlignmentScore,
    frontrunStrength,
    crowdingRisk,
  }
}
