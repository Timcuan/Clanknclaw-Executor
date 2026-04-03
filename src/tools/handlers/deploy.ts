import type { Address } from 'viem'
import { formatEther } from 'viem'
import { createLogger } from '../../logger.js'
import { state } from '../../state.js'
import { trackedWallets } from '../../tracked-wallets.js'
import { fetchDexscreenerTokenData } from '../screening.js'
import { buildDeployConfig, claimTokenRewards, deployToken, getTokenRewards, uploadTokenAssets } from '../deployer.js'
import { getCanonicalOurWallet, getSignerWallet, getWalletBalanceSummary } from '../../wallet.js'
import { sendDeployNotification } from '../../telegram.js'
import { assertRewardSafety, compactSocialLinks, deployTokenArgsSchema, isPlaceholderImageUrl, isRoutineSkipNotification, ROUTINE_SKIP_NOTIFICATION_COOLDOWN_MS } from '../tool-utils.js'
import type { ToolHandler } from '../executor.js'

const log = createLogger('executor')

export const deployToolHandlers: Record<string, ToolHandler> = {
  async deploy_token(args) {
    const deployArgs = deployTokenArgsSchema.parse(args)
    if (deployArgs.sourceChain === 'base' && !deployArgs.triggerSignal.includes('frontrun')) {
      throw new Error(
        'Base-native tokens from on-chain sources cannot be cross-chain replicated. For Twitter frontrun signals, set triggerSignal to twitter_frontrun.',
      )
    }
    const ourWallet = getCanonicalOurWallet()
    const socialLinks = compactSocialLinks(deployArgs.socialLinks)
    let resolvedImageUrl = deployArgs.imageUrl
    let resolvedDescription = deployArgs.description
    let resolvedName = deployArgs.name
    let resolvedSymbol = deployArgs.symbol
    if (!resolvedImageUrl || !resolvedDescription) {
      log.info({ address: deployArgs.sourceTokenAddress }, 'Incomplete metadata provided, re-fetching for fidelity...')
      const dexChainMap: Record<string, string> = { solana: 'solana', bsc: 'bsc', base: 'base' }
      const dexChain = dexChainMap[deployArgs.sourceChain] ?? deployArgs.sourceChain
      const [dexTokenData, pumpImageUrl] = await Promise.all([
        fetchDexscreenerTokenData(dexChain, deployArgs.sourceTokenAddress).catch(() => null),
        deployArgs.sourceChain === 'solana'
          ? fetch(`https://frontend-api.pump.fun/coins/${deployArgs.sourceTokenAddress}`, { signal: AbortSignal.timeout(5000) })
              .then(async (response) => {
                if (!response.ok) return undefined
                const data = (await response.json()) as { image_url?: string }
                return data.image_url
              })
              .catch(() => undefined)
          : Promise.resolve(undefined),
      ])
      resolvedImageUrl = resolvedImageUrl || dexTokenData?.imageUrl || pumpImageUrl || ''
      resolvedDescription = resolvedDescription || dexTokenData?.description || ''
      resolvedName = resolvedName || dexTokenData?.name || deployArgs.name
      resolvedSymbol = resolvedSymbol || dexTokenData?.symbol || deployArgs.symbol
    }
    if (!resolvedImageUrl) {
      log.warn({ address: deployArgs.sourceTokenAddress }, 'No image found for token — deploying text-only fallback')
    }
    const candidateImageUrls: string[] = []
    if (resolvedImageUrl && !isPlaceholderImageUrl(resolvedImageUrl)) candidateImageUrls.push(resolvedImageUrl)
    candidateImageUrls.push(`https://dd.dexscreener.com/ds-data/tokens/${deployArgs.sourceChain}/${deployArgs.sourceTokenAddress}.png`)
    if (candidateImageUrls.length === 0) {
      throw new Error(`No image source found for ${resolvedSymbol}. Skip this candidate and try the next one.`)
    }
    const { imageUri, metadataUri } = await uploadTokenAssets({
      name: resolvedName,
      symbol: resolvedSymbol,
      description: resolvedDescription,
      imageUrl: candidateImageUrls[0] || '',
      imageUrlFallbacks: candidateImageUrls.slice(1),
      ...(socialLinks !== undefined ? { socialLinks } : {}),
    })
    const deployParams = await buildDeployConfig({
      name: resolvedName,
      symbol: resolvedSymbol,
      imageUri,
      metadataUri,
      description: resolvedDescription,
      ...(socialLinks !== undefined ? { socialLinks } : {}),
      ...(deployArgs.aiContext !== undefined ? { aiGeneratedContext: deployArgs.aiContext } : {}),
    })
    assertRewardSafety(deployParams.rewards, ourWallet)
    const result = await deployToken(deployParams)
    await state.addToken({
      address: result.address,
      name: resolvedName,
      symbol: resolvedSymbol,
      chainId: 8453,
      deployedAt: Date.now(),
      txHash: result.txHash,
      tokenAdmin: deployParams.tokenAdmin,
      trackedWalletLabel: deployArgs.trackedWalletLabel,
      sourceChain: deployArgs.sourceChain,
      sourceTokenAddress: deployArgs.sourceTokenAddress,
      sourceTokenSymbol: deployArgs.sourceTokenSymbol,
      triggerSignal: deployArgs.triggerSignal,
      status: 'active',
      totalFeesClaimedETH: 0,
      lastChecked: Date.now(),
      volume24h: 0,
      snapshotHistory: [],
    })
    await trackedWallets.markUsed(deployArgs.trackedWalletAddress as Address)
    void sendDeployNotification({
      name: resolvedName,
      symbol: resolvedSymbol,
      address: result.address,
      txHash: result.txHash,
      trackedWallet: deployArgs.trackedWalletLabel,
      sourceChain: deployArgs.sourceChain,
      signal: deployArgs.triggerSignal,
    })
    return { address: result.address, txHash: result.txHash }
  },

  async list_deployed_tokens(args) {
    const tokens = await state.listTokens(args['status'] as 'active' | 'dead' | 'pending' | undefined)
    return tokens.map((token) => ({
      address: token.address,
      symbol: token.symbol,
      status: token.status,
      sourceChain: token.sourceChain,
      sourceTokenSymbol: token.sourceTokenSymbol,
      triggerSignal: token.triggerSignal,
      deployedAt: token.deployedAt,
      lastChecked: token.lastChecked,
      volume24h: token.volume24h,
      totalFeesClaimedETH: token.totalFeesClaimedETH,
    }))
  },

  async get_token_performance(args) {
    return fetchDexscreenerTokenData('base', args['tokenAddress'] as string)
  },

  async get_pending_rewards(args) {
    const tokenAddress = args['tokenAddress'] as Address
    const pendingRewards = await getTokenRewards(tokenAddress)
    return {
      tokenAddress,
      pendingRewardsWei: pendingRewards.toString(),
      pendingRewardsETH: formatEther(pendingRewards),
      claimable: pendingRewards > 0n,
    }
  },

  async claim_rewards(args) {
    const txHash = await claimTokenRewards(args['tokenAddress'] as Address)
    return { txHash, success: txHash !== null }
  },

  async update_token_status(args) {
    await state.updateToken(args['tokenAddress'] as Address, {
      status: args['status'] as 'active' | 'dead' | 'pending',
      lastChecked: Date.now(),
      ...(args['volume24h'] !== undefined ? { volume24h: args['volume24h'] as number } : {}),
    })
    return { success: true }
  },

  async record_lesson(args) {
    const { addLesson } = await import('../../lessons.js')
    const tokenAddress = args['tokenAddress'] as Address | undefined
    await addLesson({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      ...(tokenAddress !== undefined ? { tokenAddress } : {}),
      outcome: args['outcome'] as 'profitable' | 'dead' | 'pending',
      content: args['content'] as string,
      role: args['role'] as 'SCREENER' | 'MANAGER' | 'GENERAL',
      pinned: (args['pinned'] as boolean) ?? false,
      createdAt: Date.now(),
      confidence: args['confidence'] as number,
    })
    return { success: true }
  },

  async get_wallet_balance() {
    return getWalletBalanceSummary(getSignerWallet())
  },

  async notify_telegram(args) {
    const { sendMessage, sendThrottledMessage } = await import('../../telegram.js')
    const message = typeof args['message'] === 'string' ? args['message'] : undefined
    if (!message || message.trim().length === 0) throw new Error('notify_telegram requires a non-empty message')
    if (isRoutineSkipNotification(message)) {
      await sendThrottledMessage('screener:routine-skip', message, ROUTINE_SKIP_NOTIFICATION_COOLDOWN_MS)
    } else {
      await sendMessage(message)
    }
    return { success: true }
  },
}
