import { buildNarrativeHints } from '../../narrative-intelligence.js'
import { getSourceHealth } from '../../source-health.js'
import type { DeployUrgency, FeeMode, LaunchStyle, MarketIntelligence, PredictedPattern, SelectionVerdict, SignalTier, ThesisType, TrendingToken } from '../../types.js'
import { hasFreshSignal, isPromisingBaseBurst, isWeakOnchainSignal } from '../../tools/tool-utils.js'
import { fetchBaseSource } from '../../contract-extractor.js'
import { analyzeContract } from '../../contract-analyzer.js'

const MIN_HOLDER_COUNT = 30
const STRONG_ONCHAIN_VOLUME_USD = 5000
const STRONG_ONCHAIN_SWAPS = 15

function buildReasonCodes(token: TrendingToken): string[] {
  const reasons: string[] = []
  if (token.source === 'twitter') {
    reasons.push('explicit_social_deploy')
    if (token.volume1h >= 6000) reasons.push('fresh_social_momentum')
    if (token.swaps1h >= 15) reasons.push('high_social_velocity')
    return reasons.slice(0, 4)
  }
  if (token.volume1h >= STRONG_ONCHAIN_VOLUME_USD) reasons.push('strong_volume')
  else if (token.volume1h >= 5000) reasons.push('good_volume')
  if (token.swaps1h >= STRONG_ONCHAIN_SWAPS) reasons.push('strong_swaps')
  else if (token.swaps1h >= 10) reasons.push('active_swaps')
  if (token.holderCount >= 100) reasons.push('healthy_holders')
  else if (token.holderCount >= MIN_HOLDER_COUNT) reasons.push('sufficient_holders')
  if (token.source === 'gmgn') reasons.push('gmgn_ranked')
  if (token.source === 'geckoterminal') reasons.push('gecko_ranked')
  if (token.source === 'dexscreener') reasons.push('dex_profile')
  if (token.source === 'base') reasons.push('base_activity')
  if ((token.themeTags ?? []).includes('bankrbot')) reasons.push('bankrbot_signal')
  if ((token.themeTags ?? []).includes('bankr')) reasons.push('bankr_signal')
  if ((token.themeTags ?? []).includes('zora')) reasons.push('zora_signal')
  if ((token.themeTags ?? []).includes('base_native')) reasons.push('base_native')
  return reasons.slice(0, 4)
}

function buildThemeTags(token: TrendingToken): string[] {
  const tags = new Set<string>(token.themeTags ?? [])
  tags.add(token.chain)
  tags.add(token.source)
  if (token.source === 'twitter') {
    tags.add('twitter')
    tags.add('deploy')
    tags.add('social')
  }
  if (token.source === 'base') {
    tags.add('base')
    tags.add('base_native')
  }
  if (token.source !== 'twitter') tags.add('momentum')
  const text = `${token.name} ${token.symbol}`.toLowerCase()
  if (text.includes('ai')) tags.add('ai')
  if (text.includes('cat') || text.includes('dog') || text.includes('pepe') || text.includes('meme')) tags.add('meme')
  if (text.includes('base')) tags.add('base')
  if (text.includes('bankr')) tags.add('bankr')
  if (text.includes('zora') || text.includes('creator')) tags.add('zora')
  if (text.includes('sol')) tags.add('solana')
  if (text.includes('bnb') || text.includes('bsc')) tags.add('bsc')
  return Array.from(tags).slice(0, 6)
}

function buildConfidenceSummary(token: TrendingToken, signalTier: SignalTier, deployUrgency: DeployUrgency): string {
  if (token.source === 'twitter') {
    return `${signalTier} confidence: fresh explicit deploy post on X with social momentum; ${deployUrgency} action.`
  }
  const volumeDescriptor = token.volume1h >= STRONG_ONCHAIN_VOLUME_USD ? 'strong volume' : 'good volume'
  const swapDescriptor = token.swaps1h >= STRONG_ONCHAIN_SWAPS ? 'strong swaps' : 'moderate swaps'
  return `${signalTier} confidence: ${volumeDescriptor}, ${swapDescriptor}, ${token.source} source; ${deployUrgency} action.`
}

function inferThesisType(token: TrendingToken): ThesisType {
  const text = `${token.name} ${token.symbol} ${(token.themeTags ?? []).join(' ')}`.toLowerCase()
  if (token.source === 'twitter') return 'cto'
  if (text.includes('cto') || text.includes('community')) return 'cto'
  if (text.includes('infra') || text.includes('tool')) return 'infrastructure'
  if (text.includes('ai')) return 'ai'
  if (text.includes('meme') || text.includes('pepe') || text.includes('dog') || text.includes('cat')) return 'meme'
  if (text.includes('narrative')) return 'narrative'
  if (token.source === 'gmgn' || token.source === 'dexscreener' || token.source === 'geckoterminal') return 'meta'
  return 'unknown'
}

function inferLaunchStyle(token: TrendingToken): LaunchStyle {
  const text = `${token.name} ${token.symbol} ${(token.themeTags ?? []).join(' ')}`.toLowerCase()
  if (text.includes('cto') || text.includes('community')) return 'cto'
  if (text.includes('fair_launch')) return 'fair_launch'
  if (text.includes('stealth_launch')) return 'stealth_launch'
  if (text.includes('infra') || text.includes('tool') || text.includes('utility')) return 'utility'
  if (text.includes('copy')) return 'copycat'
  if (text.includes('meme') || text.includes('pepe') || text.includes('dog') || text.includes('cat')) return 'meme'
  return 'unknown'
}

function buildPumpDrivers(token: TrendingToken, intelligence: MarketIntelligence): string[] {
  const drivers: string[] = []
  if (token.source === 'twitter') drivers.push('explicit_deploy_post')
  if (token.crossSourceCount !== undefined && token.crossSourceCount > 1) drivers.push('cross_source_confirmation')
  if (token.volume1h >= STRONG_ONCHAIN_VOLUME_USD) drivers.push('strong_onchain_volume')
  if (token.swaps1h >= STRONG_ONCHAIN_SWAPS) drivers.push('high_swap_velocity')
  if ((token.themeTags ?? []).some((tag) => intelligence.currentMeta.includes(tag))) drivers.push('hot_meta_alignment')
  if ((token.themeTags ?? []).some((tag) => intelligence.emergingMeta.includes(tag))) drivers.push('emerging_meta_alignment')
  return drivers.slice(0, 4)
}

function buildRiskFlags(token: TrendingToken, intelligence: MarketIntelligence): string[] {
  const risks: string[] = []
  if (token.marketCap > 0 && token.marketCap < 30_000) risks.push('tiny_market_cap')
  if (token.holderCount > 0 && token.holderCount < MIN_HOLDER_COUNT) risks.push('thin_holder_base')
  if (token.crossSourceCount === 1) risks.push('single_source_signal')
  if ((token.themeTags ?? []).some((tag) => intelligence.avoidTags.includes(tag))) risks.push('cooling_meta')
  if (token.needsTwitterConfirmation) risks.push('needs_social_confirmation')
  return risks.slice(0, 4)
}

function getCatalystScore(token: TrendingToken, pumpDrivers: string[]): number {
  let score = 0
  if (token.source === 'twitter') score += 40
  score += pumpDrivers.length * 12
  if (token.deployUrgency === 'immediate') score += 20
  if ((token.themeTags ?? []).includes('base_native')) score += 10
  return Math.min(100, score)
}

function getNoveltyScore(token: TrendingToken, intelligence: MarketIntelligence): number {
  let score = 45
  if ((token.themeTags ?? []).some((tag) => intelligence.emergingMeta.includes(tag))) score += 25
  if ((token.themeTags ?? []).some((tag) => intelligence.currentMeta.includes(tag))) score += 10
  if (token.crossSourceCount === 1) score += 5
  return Math.min(100, score)
}

function getCopycatScore(token: TrendingToken): number {
  const text = `${token.name} ${token.symbol}`.toLowerCase()
  let score = 10
  if (text.includes('copy')) score += 35
  if (text.includes('cto')) score += 10
  if (text.includes('ai')) score += 10
  return Math.min(100, score)
}

function getCtoLikelihood(token: TrendingToken): number {
  const text = `${token.name} ${token.symbol}`.toLowerCase()
  let score = token.source === 'twitter' ? 75 : 20
  if (text.includes('cto') || text.includes('community')) score += 15
  return Math.min(100, score)
}

function getNarrativeStrength(token: TrendingToken, intelligence: MarketIntelligence): number {
  let score = token.signalTier === 'high' ? 70 : token.signalTier === 'medium' ? 50 : 30
  if ((token.themeTags ?? []).some((tag) => intelligence.currentMeta.includes(tag))) score += 15
  if ((token.themeTags ?? []).some((tag) => intelligence.emergingMeta.includes(tag))) score += 10
  return Math.min(100, score)
}

function getConfidenceDecay(token: TrendingToken): number {
  if (token.source === 'twitter') return 6
  if (token.source === 'base') return 8
  if (token.source === 'geckoterminal') return 12
  return 16
}

function getFreshnessScore(token: TrendingToken): number {
  const timestamp = token.signalTimestamp
  if (timestamp === undefined) return Math.max(0, 100 - getConfidenceDecay(token))
  const ageMinutes = Math.max(0, (Date.now() - timestamp) / 60_000)
  if (ageMinutes <= 3) return 95
  if (ageMinutes <= 10) return 85
  if (ageMinutes <= 20) return 72
  if (ageMinutes <= 45) return 58
  return 40
}

function getBaseFitScore(token: TrendingToken, intelligence: MarketIntelligence, launchStyle: LaunchStyle, catalystScore: number, narrativeStrength: number): number {
  let score = 45
  score += Math.round(catalystScore * 0.25)
  score += Math.round(narrativeStrength * 0.2)
  if (token.source === 'base') score += 15
  if ((token.themeTags ?? []).includes('base')) score += 10
  if ((token.themeTags ?? []).includes('bankrbot')) score += 16
  if ((token.themeTags ?? []).includes('bankr')) score += 12
  if ((token.themeTags ?? []).includes('zora')) score += 10
  if ((token.themeTags ?? []).includes('base_native')) score += 8
  if (launchStyle === 'cto' || launchStyle === 'fair_launch' || launchStyle === 'meme') score += 8
  if ((token.themeTags ?? []).some((tag) => intelligence.avoidTags.includes(tag))) score -= 18
  return Math.max(0, Math.min(100, score))
}

function predictPattern(token: TrendingToken): PredictedPattern {
  if (token.source === 'twitter') return 'instant-spike'
  if ((token.name + token.symbol).toLowerCase().includes('cto')) return 'cto-revival'
  if (token.volume1h >= STRONG_ONCHAIN_VOLUME_USD && token.swaps1h >= STRONG_ONCHAIN_SWAPS) return 'slow-burn'
  return 'unclear'
}

function selectVerdict(token: TrendingToken, riskFlags: string[], baseFitScore: number): SelectionVerdict {
  if (token.deployUrgency === 'immediate' && !riskFlags.includes('cooling_meta') && baseFitScore >= 65) return 'front-run'
  if (token.deployUrgency === 'review' && baseFitScore >= 50) return 'watch'
  return 'skip'
}

function buildSelectionRationale(token: TrendingToken, thesisType: ThesisType, pumpDrivers: string[], riskFlags: string[]): string {
  const driver = pumpDrivers[0]?.replaceAll('_', ' ') ?? 'limited confirmation'
  const risk = riskFlags[0]?.replaceAll('_', ' ') ?? 'manageable risk'
  if (token.source === 'twitter') return `Front-run candidate: explicit deploy signal with ${driver}; ${risk}.`
  return `${thesisType} candidate with ${driver}; ${risk}.`
}

function getRecommendedFeeMode(token: TrendingToken): FeeMode {
  if (token.source === 'twitter') return 'dynamic'
  if (token.swaps1h >= STRONG_ONCHAIN_SWAPS * 2) return 'dynamic'
  return 'static'
}

function buildBlockers(token: TrendingToken, intelligence: MarketIntelligence): string[] {
  const blockers: string[] = []
  if (token.needsTwitterConfirmation) blockers.push('needs_social_confirmation')
  if ((token.themeTags ?? []).some((tag) => intelligence.avoidTags.includes(tag))) blockers.push('cooling_meta')
  if ((token.deployUrgency ?? 'skip') === 'skip') blockers.push('timing_not_compelling')
  return blockers
}

function buildRecommendedWalletTags(token: TrendingToken, intelligence: MarketIntelligence): string[] {
  const tags = new Set<string>(token.themeTags ?? [])
  for (const tag of intelligence.currentMeta) {
    if (tags.has(tag)) tags.add('hot_meta')
  }
  return Array.from(tags).slice(0, 6)
}

export function computeSignalScore(token: TrendingToken): number {
  let score = 0
  switch (token.source) {
    case 'twitter': score += 240; break
    case 'gmgn': score += 70; break
    case 'geckoterminal': score += 65; break
    case 'base': score += 60; break
    case 'dexscreener': score += 50; break
  }
  score += Math.min(token.volume1h / 100, 160)
  score += Math.min(token.swaps1h * 4, 120)
  if (token.source === 'base') {
    score += Math.min(token.swaps1h * 2, 60)
    if (hasFreshSignal(token, 10)) score += 24
    else if (hasFreshSignal(token, 30)) score += 12
  }
  if ((token.themeTags ?? []).includes('bankrbot')) score += 24
  if ((token.themeTags ?? []).includes('bankr')) score += 12
  if ((token.themeTags ?? []).includes('zora')) score += 10
  if ((token.themeTags ?? []).includes('base_native')) score += 8
  if (token.holderCount >= 100) score += 40
  else if (token.holderCount >= MIN_HOLDER_COUNT) score += 20
  else if (token.holderCount === 0) score += 5
  if (token.marketCap > 0 && token.marketCap < 25000) score -= 20
  if (token.marketCap > 5000000) score -= 15

  // Thin holder penalty
  if ((token.holderCount ?? 0) < 50) score -= 25

  // Single source with low volume penalty
  if ((token.crossSourceCount ?? 1) === 1 && (token.volume1h ?? 0) < 5000) score -= 30

  // priceChange1h momentum
  const priceChange = token.priceChange1h ?? 0
  if (priceChange > 50) score += 20
  else if (priceChange > 20) score += 10
  else if (priceChange < -10) score -= 15

  // buyRatio pressure
  const buyRatio = token.buyRatio ?? 0.5
  if (buyRatio > 0.75) score += 15
  else if (buyRatio > 0.60) score += 8
  else if (buyRatio < 0.40) score -= 10

  // volumeVelocity acceleration
  const velocity = token.volumeVelocity ?? 0
  if (velocity > 3.0) score += 20
  else if (velocity > 1.5) score += 10

  return Math.round(score)
}

function getSignalTier(score: number): SignalTier {
  if (score >= 200) return 'high'
  if (score >= 90) return 'medium'
  return 'low'
}

export function computeDeployUrgency(token: TrendingToken): DeployUrgency {
  // Immediate signals — override all thresholds
  if (token.source === 'twitter') return 'immediate'
  if (token.xSignalSource === 'bankr' || token.xSignalSource === 'clanker') return 'immediate'
  if ((token.themeTags ?? []).includes('bankrbot')) return 'immediate'
  if (token.source === 'base') {
    if (isPromisingBaseBurst(token)) return 'review'
    return 'skip'
  }
  // Conservative path — ALL conditions must be met
  const vol = token.volume1h ?? 0
  const swaps = token.swaps1h ?? 0
  if (vol >= STRONG_ONCHAIN_VOLUME_USD && swaps >= STRONG_ONCHAIN_SWAPS) return 'review'
  return 'skip'
}

function needsTwitterConfirmation(token: TrendingToken): boolean {
  if (token.source === 'twitter' || token.source === 'base') return false
  const twitterStatus = getSourceHealth().twitter.status
  if (twitterStatus !== 'healthy') return false
  return token.volume1h < 2000 && token.swaps1h < 8
}

export function enrichCandidate(token: TrendingToken, intelligence: MarketIntelligence): TrendingToken | null {
  if (isWeakOnchainSignal(token)) return null
  const signalScore = computeSignalScore(token)
  const signalTier = getSignalTier(signalScore)
  const deployUrgency = computeDeployUrgency(token)
  const preliminary: TrendingToken = {
    ...token,
    signalScore,
    signalTier,
    deployUrgency,
    reasonCodes: buildReasonCodes(token),
    needsTwitterConfirmation: needsTwitterConfirmation(token),
    isExplicitDeploySignal: token.source === 'twitter',
    themeTags: buildThemeTags(token),
    confidenceSummary: buildConfidenceSummary(token, signalTier, deployUrgency),
  }
  const thesisType = inferThesisType(preliminary)
  const launchStyle = inferLaunchStyle(preliminary)
  const pumpDrivers = buildPumpDrivers(preliminary, intelligence)
  const riskFlags = buildRiskFlags(preliminary, intelligence)
  const predictedPattern = predictPattern(preliminary)
  const catalystScore = getCatalystScore(preliminary, pumpDrivers)
  const noveltyScore = getNoveltyScore(preliminary, intelligence)
  const copycatScore = getCopycatScore(preliminary)
  const ctoLikelihood = getCtoLikelihood(preliminary)
  const narrativeStrength = getNarrativeStrength(preliminary, intelligence)
  const freshnessScore = getFreshnessScore(preliminary)
  const baseFitScore = getBaseFitScore(preliminary, intelligence, launchStyle, catalystScore, narrativeStrength)
  const blockers = buildBlockers(preliminary, intelligence)
  const selectionVerdict = selectVerdict(preliminary, riskFlags, baseFitScore)
  const narrativeHints = buildNarrativeHints(preliminary, intelligence)
  return {
    ...preliminary,
    thesisType,
    launchStyle,
    pumpDrivers,
    riskFlags,
    predictedPattern,
    catalystScore,
    noveltyScore,
    copycatScore,
    ctoLikelihood,
    narrativeStrength,
    freshnessScore,
    baseFitScore,
    selectionVerdict,
    selectionRationale: buildSelectionRationale(preliminary, thesisType, pumpDrivers, riskFlags),
    recommendedWalletTags: buildRecommendedWalletTags(preliminary, intelligence),
    recommendedFeeMode: getRecommendedFeeMode(preliminary),
    blockers,
    deployable: blockers.length === 0,
    copycatReady: false,
    copycatRationale: '',
    ...narrativeHints,
  }
}

export async function enrichCandidateWithContractAnalysis(token: TrendingToken): Promise<TrendingToken> {
  if (token.chain !== 'base') return token
  try {
    const contractSource = await fetchBaseSource(token.address)
    if (!contractSource) return token
    const analysis = analyzeContract(contractSource.sourceCode)
    const extraRiskFlags: string[] = []
    if (!analysis.isVerified) extraRiskFlags.push('unverified_contract')
    if (analysis.hasMint) extraRiskFlags.push('has_mint')
    if (analysis.hasTax) extraRiskFlags.push('has_tax')
    if (analysis.hasBlacklist) extraRiskFlags.push('has_blacklist')
    return {
      ...token,
      analysis,
      riskFlags: Array.from(new Set([...(token.riskFlags ?? []), ...extraRiskFlags])),
    }
  } catch {
    return token
  }
}
