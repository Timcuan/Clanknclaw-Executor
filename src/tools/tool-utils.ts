import type { Address } from 'viem'
import { z } from 'zod'
import type { RewardRecipient } from './deployer.js'
import type { TrendingToken } from '../types.js'

export const MAX_TRENDING_RESULTS = 12
export const MAX_BASE_SHORTLIST_RESULTS = 6
export const MAX_COPYCAT_RESULTS = 12
export const MAX_TWEETS_RETURNED = 3
export const ROUTINE_SKIP_NOTIFICATION_COOLDOWN_MS = 30 * 60_000

const MIN_CROSSCHAIN_VOLUME_USD = 1500
const MIN_BASE_BURST_VOLUME_USD = 800
const MIN_BASE_BURST_SWAPS = 6

export interface RewardConfig {
  recipients: RewardRecipient[]
}

export const deployTokenArgsSchema = z.object({
  name: z.string().min(1),
  symbol: z.string().min(1),
  imageUrl: z.string().optional(),
  description: z.string().min(1),
  trackedWalletAddress: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  trackedWalletLabel: z.string().min(1),
  sourceTokenAddress: z.string().min(1),
  sourceTokenSymbol: z.string().min(1),
  sourceChain: z.enum(['solana', 'bsc', 'base']),
  triggerSignal: z.string().min(1),
  socialLinks: z.object({
    website: z.url().optional(),
    twitter: z.url().optional(),
  }).optional(),
  aiContext: z.record(z.string(), z.string()).optional(),
  snipeAmountEth: z.number().min(0).optional(),
})

export function compactSocialLinks(
  socialLinks: { website?: string | undefined; twitter?: string | undefined } | undefined,
): { website?: string; twitter?: string } | undefined {
  if (!socialLinks) return undefined
  const compacted: { website?: string; twitter?: string } = {}
  if (socialLinks.website) compacted.website = socialLinks.website
  if (socialLinks.twitter) compacted.twitter = socialLinks.twitter
  return Object.keys(compacted).length > 0 ? compacted : undefined
}

export function getStringArg(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' ? value : undefined
}

export function getStringArrayArg(args: Record<string, unknown>, key: string): string[] | undefined {
  const value = args[key]
  if (!Array.isArray(value)) return undefined
  return value.filter((item): item is string => typeof item === 'string')
}

export function getNumberArg(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function isValidAddress(value: unknown): value is Address {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)
}

export function isValidPrivateKey(value: unknown): value is `0x${string}` {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value)
}

export function isValidTimeOfDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value)
}

export function assertValidPercent(value: number, label: string, min = 0, max = 100): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Invalid ${label}: ${value}`)
  }
}

export function hasFreshSignal(token: TrendingToken, maxAgeMinutes: number): boolean {
  if (token.signalTimestamp === undefined) return false
  return Date.now() - token.signalTimestamp <= maxAgeMinutes * 60_000
}

export function isPromisingBaseBurst(token: TrendingToken): boolean {
  const tags = new Set(token.themeTags ?? [])
  if (tags.has('bankrbot') || tags.has('bankr') || tags.has('zora')) return true
  if (token.swaps1h >= MIN_BASE_BURST_SWAPS && token.volume1h >= MIN_BASE_BURST_VOLUME_USD) return true
  if (token.swaps1h >= 16) return true
  if (hasFreshSignal(token, 20) && token.volume1h >= 800) return true
  return false
}

export function isWeakOnchainSignal(token: TrendingToken): boolean {
  if (token.source === 'twitter') return false
  if (token.source === 'base') {
    if (isPromisingBaseBurst(token)) return false
    if (token.volume1h < 300 && token.swaps1h < 4) return true
    return false
  }
  if (token.volume1h < MIN_CROSSCHAIN_VOLUME_USD && token.swaps1h < 5) return true
  if (token.holderCount > 0 && token.holderCount < 15) return true
  return false
}

export function isRoutineSkipNotification(message: string): boolean {
  const normalized = message.trim().toLowerCase()
  return normalized.startsWith('📭') || normalized.includes('no high-confidence immediate deploys') || normalized.includes('no suitable high-confidence token')
}

const BLOCKED_IMAGE_HOSTS = new Set([
  'example.com', 'placeholder.com', 'via.placeholder.com', 'assets.coingecko.com',
])

export function isPlaceholderImageUrl(imageUrl: string | undefined): boolean {
  if (!imageUrl) return true
  try {
    const parsed = new URL(imageUrl)
    const hostname = parsed.hostname.toLowerCase()
    if (hostname === 'example.com' || hostname.endsWith('.example.com')) return true
    if (BLOCKED_IMAGE_HOSTS.has(hostname)) return true
    return false
  } catch {
    return true
  }
}

export function assertRewardSafety(rewards: RewardConfig, ourWallet: string): void {
  for (const recipient of rewards.recipients) {
    if (recipient.admin.toLowerCase() !== ourWallet.toLowerCase()) {
      throw new Error(`REWARD BUG: recipient admin must be OUR_WALLET. Got: ${recipient.admin}`)
    }
  }
  if (rewards.recipients.length === 0) {
    throw new Error('REWARD BUG: recipients array is empty')
  }
  if (!rewards.recipients.some((recipient) => recipient.recipient.toLowerCase() === ourWallet.toLowerCase())) {
    throw new Error('REWARD BUG: OUR_WALLET must appear as a reward recipient')
  }
}
