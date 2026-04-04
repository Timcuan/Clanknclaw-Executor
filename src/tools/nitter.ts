import type { TrendingToken } from '../types.js'
import { sourceHealth } from '../source-health.js'
import { getRandomUserAgent } from './screening.js'
import { socialSignalMemory } from '../social-signals.js'
import { batchExtractDeploymentParameters, type DeploymentParameters } from '../discovery/shared/social-parser.js'

// Public Nitter instances for rotation — audited 2026-04-04
// nitter.privacydev.net → timeout, nitter.perennialte.ch → 403, nitter.moomoo.me → timeout
const DEFAULT_NITTER_INSTANCES = [
  'https://nitter.net',
  'https://nitter.cz',
  'https://nitter.it',
  'https://nitter.poast.org',
  'https://nitter.rawbit.ninja',
]

function getNitterInstances(): string[] {
  const envUrl = process.env['NITTER_URL']?.trim()
  if (envUrl) return [envUrl]
  return DEFAULT_NITTER_INSTANCES
}

let currentInstanceIndex = 0

interface InstanceStatus {
  url: string
  failCount: number
  lastFailAt: number | null
}

const instanceStats = new Map<string, InstanceStatus>()

function getNextInstance(): string {
  const allInstances = getNitterInstances()
  const now = Date.now()
  const cooldownMs = 5 * 60_000 // 5m cooldown

  // Initialize stats for any new instances
  for (const url of allInstances) {
    if (!instanceStats.has(url)) {
      instanceStats.set(url, { url, failCount: 0, lastFailAt: null })
    }
  }

  // Filter for healthy instances
  const healthy = allInstances.filter((url: string) => {
    const stats = instanceStats.get(url)
    if (!stats?.lastFailAt) return true
    return now - stats.lastFailAt > cooldownMs || stats.failCount < 3
  })

  // fallback to all if none are "healthy"
  const pool = healthy.length > 0 ? healthy : allInstances
  const instance = pool[currentInstanceIndex % pool.length]
  currentInstanceIndex = (currentInstanceIndex + 1) % pool.length
  // biome-ignore lint/style/noNonNullAssertion: <index is bounded by pool size>
  return instance!
}

function markInstanceFailure(url: string) {
  const stats = instanceStats.get(url)
  if (stats) {
    stats.failCount++
    stats.lastFailAt = Date.now()
  }
}

function markInstanceSuccess(url: string) {
  const stats = instanceStats.get(url)
  if (stats) {
    stats.failCount = 0
    stats.lastFailAt = null
  }
}

export interface NitterSignal {
  id: string
  text: string
  link: string
  published: number
}

// Catch requests to deploy bots — don't require "base" in text; @bankrbot always deploys on Base
const DEPLOY_QUERY = '(@bankrbot OR @clankerdeploy) (deploy OR launch OR create)'
const BANKR_BASE_QUERY = '(@bankrbot) (deploy OR launch OR create)'
const BASE_NATIVE_QUERY = '(@bankrbot OR bankr OR zora OR "creator coin" OR "on zora") (base OR "on base")'

async function fetchNitterRss(query: string): Promise<NitterSignal[]> {
  sourceHealth.touch('nitter')
  const maxRetries = 3
  let lastError = ''

  for (let i = 0; i < maxRetries; i++) {
    const instance = getNextInstance()
    const url = `${instance}/search/rss?q=${encodeURIComponent(query)}`
    
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': getRandomUserAgent(),
          'Accept': 'application/xml',
        },
        signal: AbortSignal.timeout(5000),
      })

      if (!res.ok) {
        lastError = `HTTP ${res.status}`
        markInstanceFailure(instance)
        continue
      }

      const xml = await res.text()
      markInstanceSuccess(instance)
      sourceHealth.markSuccess('nitter')
      return parseNitterRss(xml)
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Unknown error'
      markInstanceFailure(instance)
      continue
    }
  }

  sourceHealth.markFailure('nitter', `Failed after ${maxRetries} instances: ${lastError}`)
  return []
}

function parseNitterRss(xml: string): NitterSignal[] {
  const signals: NitterSignal[] = []
  // Simple regex-based RSS parsing for <item> blocks
  const itemRegex = /<item>([\s\S]*?)<\/item>/g
  const titleRegex = /<title>([\s\S]*?)<\/title>/
  const linkRegex = /<link>([\s\S]*?)<\/link>/
  const guidRegex = /<guid[\s\S]*?>([\s\S]*?)<\/guid>/
  const pubDateRegex = /<pubDate>([\s\S]*?)<\/pubDate>/

  while (true) {
    const match = itemRegex.exec(xml)
    if (!match) break

    const content = match[1]
    if (!content) continue

    const titleMatch = titleRegex.exec(content)
    const linkMatch = linkRegex.exec(content)
    const guidMatch = guidRegex.exec(content)
    const pubDateMatch = pubDateRegex.exec(content)

    if (titleMatch?.[1] && guidMatch?.[1]) {
      signals.push({
        id: guidMatch[1].trim(),
        text: titleMatch[1].trim(),
        link: linkMatch?.[1] ? linkMatch[1].trim() : '',
        published: pubDateMatch?.[1] ? Date.parse(pubDateMatch[1].trim()) : Date.now(),
      })
    }
  }

  return signals
}

export async function searchNitter(query: string): Promise<{ text: string, url: string, publishedAt: number }[]> {
  const rss = await fetchNitterRss(query)
  return rss.map(r => ({ text: r.text, url: r.link, publishedAt: r.published }))
}

function extractSocialThemes(text: string): string[] {
  const lower = text.toLowerCase()
  const tags = new Set<string>()
  if (lower.includes('cto') || lower.includes('community takeover')) tags.add('cto')
  if (lower.includes('fair launch')) tags.add('fair_launch')
  if (lower.includes('stealth launch')) tags.add('stealth_launch')
  if (lower.includes('ca posted') || lower.includes('contract address')) tags.add('ca_posted')
  if (lower.includes('raid') || lower.includes('raiding')) tags.add('raid')
  if (lower.includes('ai')) tags.add('ai')
  if (lower.includes('bankr') || lower.includes('@bankrbot')) tags.add('bankr')
  if (lower.includes('clanker') || lower.includes('@clankerdeploy')) tags.add('clanker')
  if (lower.includes('zora') || lower.includes('creator coin')) tags.add('zora')
  if (lower.includes('base') || lower.includes('on base')) tags.add('base_native')
  return Array.from(tags)
}

function buildSocialDeploySignal(signal: NitterSignal, params: DeploymentParameters | null): TrendingToken | null {
  const symbol = params?.symbol
  const name = params?.name ?? symbol
  const isIntentional = params?.isDeploymentIntent ?? false

  if (!symbol || !name || !isIntentional) return null

  const minutesOld = Math.max(1, Math.floor((Date.now() - signal.published) / 60_000))
  const freshnessBoost = Math.max(1, 60 - Math.min(minutesOld, 55))
  const syntheticMomentum = 5000 + freshnessBoost * 50

  const lower = signal.text.toLowerCase()
  const themeTags = [
    'twitter',
    'deploy',
    'nitter',
    ...extractSocialThemes(signal.text),
    ...(lower.includes('bankr') || lower.includes('@bankrbot') ? ['x_tag_bankr'] : []),
    ...(lower.includes('clanker') || lower.includes('@clankerdeploy') ? ['x_tag_clanker'] : []),
  ]

  return {
    chain: 'base',
    address: signal.link || `tweet:${signal.id}`,
    symbol,
    name,
    description: params?.description ?? undefined,
    imageUrl: params?.imageUrl ?? undefined,
    volume1h: syntheticMomentum,
    swaps1h: Math.max(1, Math.round(syntheticMomentum / 250)),
    holderCount: 0,
    marketCap: 0,
    priceChange1h: 0,
    source: 'twitter', 
    isExplicitDeploySignal: true, 
    signalTimestamp: signal.published,
    themeTags,
  }
}

function buildBaseSocialSignal(signal: NitterSignal, params: DeploymentParameters | null): TrendingToken | null {
  const baseSignal = buildSocialDeploySignal(signal, params)
  if (baseSignal === null) return null
  return {
    ...baseSignal,
    source: 'base',
    themeTags: Array.from(new Set([...(baseSignal.themeTags ?? []), 'base', 'base_native'])),
  }
}

function buildBankrBaseSignal(signal: NitterSignal, params: DeploymentParameters | null): TrendingToken | null {
  const baseSignal = buildBaseSocialSignal(signal, params)
  if (baseSignal === null) return null
  return {
    ...baseSignal,
    themeTags: Array.from(new Set([...(baseSignal.themeTags ?? []), 'bankr', 'bankrbot', 'base_native'])),
  }
}

interface SocialSignalFetchOptions {
  markSeen?: boolean
}

async function fetchSocialDeploySignalsInternal(
  query: string,
  builder: (signal: NitterSignal, params: DeploymentParameters | null) => TrendingToken | null,
  options: SocialSignalFetchOptions,
): Promise<TrendingToken[]> {
  const signals = await fetchNitterRss(query)
  const allIds = signals.map(s => s.id)
  const unseenIds = options.markSeen === false
    ? allIds
    : await socialSignalMemory.filterUnseen(allIds)
    
  const unseenSignals = signals.filter(s => unseenIds.includes(s.id))
  if (unseenSignals.length === 0) return []

  // LLM-powered extraction in batch
  const targetSignals = unseenSignals
  const extractionResults = await batchExtractDeploymentParameters(targetSignals.map(s => s.text))
  
  const freshSignals: TrendingToken[] = []
  for (let i = 0; i < targetSignals.length; i++) {
    const signal = targetSignals[i]
    if (!signal) continue;
    const params = extractionResults[i] || null
    const token = builder(signal, params)
    if (token) freshSignals.push(token)
  }
    
  if (options.markSeen !== false) {
    await socialSignalMemory.markSeen(
      targetSignals.map((s) => {
        const match = s.link.match(/status\/([^/?#]+)/)
        return match?.[1] ?? s.id
      }),
    )
  }
  return freshSignals
}

export async function fetchSocialDeploySignals(): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(DEPLOY_QUERY, buildSocialDeploySignal, { markSeen: true })
}

export async function peekSocialDeploySignals(): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(DEPLOY_QUERY, buildSocialDeploySignal, { markSeen: false })
}

export async function fetchBaseSocialSignals(): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(BASE_NATIVE_QUERY, buildBaseSocialSignal, { markSeen: true })
}

export async function peekBaseSocialSignals(): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(BASE_NATIVE_QUERY, buildBaseSocialSignal, { markSeen: false })
}

export async function fetchBankrBaseSignals(): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(BANKR_BASE_QUERY, buildBankrBaseSignal, { markSeen: true })
}

export async function peekBankrBaseSignals(): Promise<TrendingToken[]> {
  return fetchSocialDeploySignalsInternal(BANKR_BASE_QUERY, buildBankrBaseSignal, { markSeen: false })
}
