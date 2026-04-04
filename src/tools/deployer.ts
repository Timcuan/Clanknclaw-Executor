import {
  POOL_POSITIONS,
  PoolPositions,
  getTickFromMarketCap,
} from 'clanker-sdk'
import { base } from 'viem/chains'
import type { Address } from 'viem'
import { z } from 'zod'
import { getCanonicalOurWallet, getPublicClient, getWalletClient } from '../wallet.js'
import { getConfig } from '../config.js'
import { createLogger } from '../logger.js'
import { pinataCache } from './pinata-cache.js'

const log = createLogger('deployer')

const PINATA_BASE = 'https://api.pinata.cloud/pinning'

interface TokenAssets {
  name: string
  symbol: string
  description: string
  imageUrl: string
  imageUrlFallbacks?: string[]
  socialLinks?: { website?: string; twitter?: string }
}

interface UploadResult {
  imageUri: string
  metadataUri: string
  imageCid: string
  metadataCid: string
}

const PinataResponseSchema = z.object({
  IpfsHash: z.string().min(1),
})

async function pinataUploadFile(buffer: ArrayBuffer, filename: string): Promise<string> {
  const jwt = process.env['PINATA_JWT']
  if (!jwt) throw new Error('PINATA_JWT not set')

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const form = new FormData()
      form.append('file', new Blob([buffer]), filename)
      const res = await fetch(`${PINATA_BASE}/pinFileToIPFS`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${jwt}` },
        body: form,
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) throw new Error(`Pinata file upload HTTP ${res.status}`)
      const data = PinataResponseSchema.parse(await res.json())
      return data.IpfsHash
    } catch (err) {
      log.warn({ attempt, err }, 'Pinata file upload attempt failed')
      if (attempt === 3) throw new Error(`Pinata upload failed after 3 attempts: ${String(err)}`)
      await new Promise((r) => setTimeout(r, attempt * 200)) // shorter delay for tests
    }
  }
  throw new Error('unreachable')
}

async function pinataUploadJson(data: Record<string, unknown>): Promise<string> {
  const jwt = process.env['PINATA_JWT']
  if (!jwt) throw new Error('PINATA_JWT not set')

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${PINATA_BASE}/pinJSONToIPFS`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) throw new Error(`Pinata JSON upload HTTP ${res.status}`)
      const result = PinataResponseSchema.parse(await res.json())
      return result.IpfsHash
    } catch (err) {
      log.warn({ attempt, err }, 'Pinata JSON upload attempt failed')
      if (attempt === 3) throw new Error(`Pinata upload failed after 3 attempts: ${String(err)}`)
      await new Promise((r) => setTimeout(r, attempt * 200))
    }
  }
  throw new Error('unreachable')
}

export async function unpinFromPinata(cid: string): Promise<void> {
  const jwt = process.env['PINATA_JWT']
  if (!jwt) throw new Error('PINATA_JWT not set')

  const res = await fetch(`${PINATA_BASE}/unpin/${cid}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${jwt}` },
  })

  if (!res.ok && res.status !== 404) {
    throw new Error(`Pinata unpin HTTP ${res.status}: ${await res.text()}`)
  }
}

export async function uploadTokenAssets(assets: TokenAssets): Promise<UploadResult> {
  log.info({ symbol: assets.symbol }, 'Uploading token assets to Pinata')

  // Fetch image — try primary URL then fallbacks
  const imageUrlsToTry = [assets.imageUrl, ...(assets.imageUrlFallbacks ?? [])]
  let imageBuffer: ArrayBuffer | null = null
  let resolvedImageUrl = assets.imageUrl
  for (const url of imageUrlsToTry) {
    try {
      const imgRes = await fetch(url, { signal: AbortSignal.timeout(8000) })
      if (imgRes.ok) {
        imageBuffer = await imgRes.arrayBuffer()
        resolvedImageUrl = url
        if (url !== assets.imageUrl) log.info({ url }, 'Using fallback image URL')
        break
      }
    } catch (err) {
      log.warn({ url, err }, 'Image fetch attempt failed')
      // try next
    }
  }

  if (!imageBuffer) {
    log.warn({ symbol: assets.symbol }, 'No valid image found, using 1x1 transparent fallback')
    // 1x1 transparent PNG buffer
    const buf = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
      'base64',
    )
    imageBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  }
  log.debug({ resolvedImageUrl }, 'Image resolved')

  // Upload image
  let imageHash = pinataCache.get(resolvedImageUrl)
  if (!imageHash) {
    imageHash = await pinataUploadFile(imageBuffer, `${assets.symbol.toLowerCase()}.png`)
    await pinataCache.set(resolvedImageUrl, imageHash)
  } else {
    log.info({ symbol: assets.symbol, imageHash }, 'Using cached Pinata image hash')
  }
  const imageUri = `ipfs://${imageHash}`

  // Upload metadata
  const metadata: Record<string, unknown> = {
    name: assets.name,
    symbol: assets.symbol,
    description: assets.description,
    image: imageUri,
  }
  if (assets.socialLinks) metadata['links'] = assets.socialLinks

  const metaHash = await pinataUploadJson(metadata)
  const metadataUri = `ipfs://${metaHash}`

  log.info({ symbol: assets.symbol, imageUri, metadataUri }, 'Pinata upload complete')
  return { imageUri, metadataUri, imageCid: imageHash, metadataCid: metaHash }
}

// ─── Clanker Deploy Wrapper ───────────────────────────────────────────────────

export interface RewardRecipient {
  admin: Address
  recipient: Address
  bps: number
  token: 'Both' | 'Paired' | 'Clanker'
}

export interface ClankerDeployParams {
  name: string
  symbol: string
  image: string
  tokenAdmin: Address
  chainId: number
  metadata?: { description?: string; socialMediaUrls?: { platform: string; url: string }[] }
  context: { interface: string; platform?: string; messageId?: string; id?: string }
  pool: { pairedToken: 'WETH' | Address; tickIfToken0IsClanker: number; tickSpacing: number; positions: { tickLower: number; tickUpper: number; positionBps: number }[] }
  fees:
    | { type: 'static'; clankerFee: number; pairedFee: number }
    | {
        type: 'dynamic'
        baseFee: number
        maxFee: number
        referenceTickFilterPeriod: number
        resetPeriod: number
        resetTickFilter: number
        feeControlNumerator: number
        decayFilterBps: number
      }
  rewards: { recipients: RewardRecipient[] }
  vanity: boolean
  amount: bigint
}

interface DeployConfigInput {
  name: string
  symbol: string
  metadataUri: string
  imageUri: string
  description?: string
  socialLinks?: { website?: string; twitter?: string }
  aiGeneratedContext?: { interface?: string; platform?: string; messageId?: string; id?: string }
  snipeAmountEth?: number
}

const standardPositions = POOL_POSITIONS[PoolPositions.Standard]
const STANDARD_TICK_UPPER = standardPositions[0]?.tickUpper ?? 0

function alignTick(tick: number, spacing: number): number {
  return Math.round(tick / spacing) * spacing
}

// Standard Clanker pool config — starting mcap specified in WETH directly
function computeDefaultPool(defaultMarketCapEth: number): ClankerDeployParams['pool'] {
  const standardPositions = POOL_POSITIONS[PoolPositions.Standard]
  const fallbackPool = {
    pairedToken: 'WETH' as const,
    tickIfToken0IsClanker: standardPositions[0]?.tickLower ?? 0,
    tickSpacing: 200,
    positions: standardPositions as { tickLower: number; tickUpper: number; positionBps: number }[],
  }
  if (!Number.isFinite(defaultMarketCapEth) || defaultMarketCapEth <= 0) return fallbackPool
  const startingMcapEth = Math.max(0.1, defaultMarketCapEth)
  const { tickIfToken0IsClanker: rawTick } = getTickFromMarketCap(startingMcapEth)
  const alignedTick = alignTick(rawTick, 200)

  return {
    pairedToken: 'WETH',
    tickIfToken0IsClanker: alignedTick,
    tickSpacing: 200,
    // Standard range: starting tick → POOL_POSITIONS.Standard upper bound (~$1.5B)
    positions: [{ tickLower: alignedTick, tickUpper: STANDARD_TICK_UPPER, positionBps: 10000 }],
  }
}

const DEFAULT_DYNAMIC_FEE_TEMPLATE = {
  referenceTickFilterPeriod: 30,
  resetPeriod: 120,
  resetTickFilter: 125,
  feeControlNumerator: 500000000,
  decayFilterBps: 7500,
} as const

export function buildRewardRecipients(ourWallet: Address, feeRecipient: Address): RewardRecipient[] {
  return [
    {
      admin: ourWallet,        // always us — retain right to update recipient
      recipient: feeRecipient, // where fees go — defaults to ourWallet
      bps: 10000,
      token: 'Both',
    },
  ]
}

export async function buildDeployConfig(input: DeployConfigInput): Promise<ClankerDeployParams> {
  const ourWallet = getCanonicalOurWallet()
  const config = await getConfig()

  // Allow overrides from user-config.json (changeable via Telegram /setadmin, /setrecipient)
  const tokenAdmin = (config.walletOverrides.tokenAdmin as Address | undefined) ?? ourWallet
  const feeRecipient = (config.walletOverrides.feeRecipient as Address | undefined) ?? ourWallet

  const socialMediaUrls: { platform: string; url: string }[] = []
  if (input.socialLinks?.website) socialMediaUrls.push({ platform: 'website', url: input.socialLinks.website })
  if (input.socialLinks?.twitter) socialMediaUrls.push({ platform: 'x', url: input.socialLinks.twitter })

  return {
    name: input.name,
    symbol: input.symbol,
    image: input.imageUri,
    tokenAdmin,
    chainId: base.id,

    metadata: {
      description: input.description ?? `${input.name} — trending on Base`,
      ...(socialMediaUrls.length > 0 ? { socialMediaUrls } : {}),
    },

    context: {
      interface: 'executor',
      platform: 'base',
      ...(input.aiGeneratedContext ?? {}),
    },

    pool: computeDefaultPool(config.deployment.defaultMarketCapEth),

    fees:
      config.deployment.fees.type === 'static'
        ? {
            type: 'static',
            clankerFee: Math.round(config.deployment.fees.clankerFeePercent * 100),
            pairedFee: Math.round(config.deployment.fees.pairedFeePercent * 100),
          }
        : {
            type: 'dynamic',
            baseFee: Math.round(config.deployment.fees.minFeePercent * 100),
            maxFee: Math.round(config.deployment.fees.maxFeePercent * 100),
            ...DEFAULT_DYNAMIC_FEE_TEMPLATE,
          },

    rewards: {
      recipients: buildRewardRecipients(ourWallet, feeRecipient),
    },

    vanity: config.deployment.vanityAddress,
    amount: input.snipeAmountEth ? BigInt(Math.floor(input.snipeAmountEth * 1e18)) : 0n,
  }
}

export interface DeployResult {
  address: Address
  txHash: `0x${string}`
}

export async function deployToken(params: ClankerDeployParams): Promise<DeployResult> {
  const { Clanker } = await import('clanker-sdk/v4')
  const wallet = getWalletClient()
  const publicClient = getPublicClient()
  const clanker = new Clanker({ wallet: wallet as never, publicClient: publicClient as never })

  log.info({ name: params.name, symbol: params.symbol }, 'Deploying token via Clanker v4')

  // ClankerDeployParams is compatible with ClankerTokenV4 input
  const result = await clanker.deploy(params as Parameters<typeof clanker.deploy>[0])

  if ('error' in result && result.error) {
    throw new Error(`Clanker deploy failed: ${String(result.error)}`)
  }

  const { address } = await result.waitForTransaction()
  log.info({ address, txHash: result.txHash }, 'Token deployed successfully')

  return { address: address as Address, txHash: result.txHash }
}

export async function getTokenRewards(tokenAddress: Address): Promise<bigint> {
  const { Clanker } = await import('clanker-sdk/v4')
  const wallet = getWalletClient()
  const publicClient = getPublicClient()
  const clanker = new Clanker({ wallet: wallet as never, publicClient: publicClient as never })
  const ourWallet = getCanonicalOurWallet()
  const config = await getConfig()
  const feeRecipient = (config.walletOverrides.feeRecipient as Address | undefined) ?? ourWallet

  return clanker.availableRewards({ token: tokenAddress, rewardRecipient: feeRecipient })
}

export async function claimTokenRewards(tokenAddress: Address): Promise<`0x${string}` | null> {
  const { Clanker } = await import('clanker-sdk/v4')
  const wallet = getWalletClient()
  const publicClient = getPublicClient()
  const clanker = new Clanker({ wallet: wallet as never, publicClient: publicClient as never })
  const ourWallet = getCanonicalOurWallet()
  const config = await getConfig()
  const feeRecipient = (config.walletOverrides.feeRecipient as Address | undefined) ?? ourWallet

  log.info({ tokenAddress, feeRecipient }, 'Claiming token rewards')
  const result = await clanker.claimRewards({ token: tokenAddress, rewardRecipient: feeRecipient })

  if (result.error) {
    log.warn({ tokenAddress, error: result.error }, 'Claim rewards failed')
    return null
  }

  return result.txHash
}
