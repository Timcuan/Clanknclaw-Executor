import type { Address } from 'viem'
import { formatEther } from 'viem'
import { createLogger } from '../../logger.js'
import { state } from '../../state.js'
import { trackedWallets } from '../../tracked-wallets.js'
import { fetchGmgnTokenData } from '../screening.js'
import { buildDeployConfig, claimTokenRewards, deployToken, getTokenRewards, uploadTokenAssets } from '../deployer.js'
import { getCanonicalOurWallet, getPublicClient, getSignerWallet, getWalletBalanceSummary } from '../../wallet.js'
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
    // Optimization: Skip redundant metadata re-fetch if both description and image are already present (high-fidelity social triggers)
    if (!resolvedImageUrl || !resolvedDescription) {
      log.info({ address: deployArgs.sourceTokenAddress, trigger: deployArgs.triggerSignal }, 'Incomplete metadata provided, re-fetching for fidelity...')
      const dexChainMap: Record<string, string> = { solana: 'solana', bsc: 'bsc', base: 'base' }
      const dexChain = dexChainMap[deployArgs.sourceChain] ?? deployArgs.sourceChain
      const [gmgnTokenData, pumpImageUrl] = await Promise.all([
        fetchGmgnTokenData(dexChain, deployArgs.sourceTokenAddress).catch(() => null),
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
      resolvedImageUrl = resolvedImageUrl || gmgnTokenData?.imageUrl || pumpImageUrl || ''
      resolvedDescription = resolvedDescription || gmgnTokenData?.description || ''
      resolvedName = resolvedName || gmgnTokenData?.name || deployArgs.name
      resolvedSymbol = resolvedSymbol || gmgnTokenData?.symbol || deployArgs.symbol
    }
    if (!resolvedImageUrl) {
      log.warn({ address: deployArgs.sourceTokenAddress }, 'No image found for token — deploying text-only fallback')
    }
    const candidateImageUrls: string[] = []
    if (resolvedImageUrl && !isPlaceholderImageUrl(resolvedImageUrl)) candidateImageUrls.push(resolvedImageUrl)
    // Dexscreener fallback URL removed in lean migration
    if (candidateImageUrls.length === 0) {
      throw new Error(`No image source found for ${resolvedSymbol}. Skip this candidate and try the next one.`)
    }
    const { imageUri, metadataUri, imageCid, metadataCid } = await uploadTokenAssets({
      name: resolvedName,
      symbol: resolvedSymbol,
      description: resolvedDescription,
      imageUrl: candidateImageUrls[0] || '',
      imageUrlFallbacks: candidateImageUrls.slice(1),
      ...(socialLinks !== undefined ? { socialLinks } : {}),
    })

    // Hardcoded to 0 per user requirement — we do not buy our own tokens.
    const snipeAmountEth = 0
    if (deployArgs.snipeAmountEth && deployArgs.snipeAmountEth > 0) {
      log.info({ symbol: resolvedSymbol }, 'Ignoring requested snipe amount — hardcoded to 0 for safety')
    }

    const deployParams = await buildDeployConfig({
      name: resolvedName,
      symbol: resolvedSymbol,
      imageUri,
      metadataUri,
      description: resolvedDescription,
      ...(socialLinks !== undefined ? { socialLinks } : {}),
      ...(deployArgs.aiContext !== undefined ? { aiGeneratedContext: deployArgs.aiContext } : {}),
      snipeAmountEth,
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
      ipfs: {
        imageCid,
        metadataCid,
      },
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
    return fetchGmgnTokenData('base', args['tokenAddress'] as string)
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

  async get_token_balance(args) {
    const tokenAddress = args['tokenAddress'] as Address
    const ourWallet = getCanonicalOurWallet()
    const publicClient = getPublicClient()
    const { parseAbi } = await import('viem')
    const abi = parseAbi(['function balanceOf(address) view returns (uint256)'])
    try {
      const balance = await publicClient.readContract({
        address: tokenAddress,
        abi,
        functionName: 'balanceOf',
        args: [ourWallet],
      })
      return { tokenAddress, balanceWei: balance.toString(), balanceETH: formatEther(balance) }
    } catch (err) {
      log.warn({ tokenAddress, err }, 'Failed to fetch token balance')
      return { tokenAddress, balanceWei: '0', balanceETH: '0' }
    }
  },

  async check_deploy_history(args) {
    const symbol = args['sourceSymbol'] as string
    if (!symbol) throw new Error('sourceSymbol is required')

    // Cross-chain recent deploy check (7-day window)
    const recentCheck = await state.isDeployedRecently(symbol, 7)

    // Full history for this symbol
    const history = await state.listTokens()
    const filtered = history.filter(
      (t) =>
        t.symbol.toLowerCase() === symbol.toLowerCase() ||
        t.sourceTokenSymbol?.toLowerCase() === symbol.toLowerCase(),
    )

    return {
      blocked: recentCheck.blocked,
      reason: recentCheck.reason,
      unblocksAt: recentCheck.unblocksAt,
      history: filtered.map((t) => ({
        address: t.address,
        sourceChain: t.sourceChain,
        deployedAt: t.deployedAt,
        status: t.status,
        totalFeesClaimedETH: t.totalFeesClaimedETH,
      })),
    }
  },

  async batch_get_active_metadata() {
    const activeTokens = await state.listTokens('active')
    if (activeTokens.length === 0) return []

    const results = await Promise.all(
      activeTokens.map(async (token) => {
        try {
          const [perf, rewards] = await Promise.all([
            fetchGmgnTokenData('base', token.address).catch(() => null),
            getTokenRewards(token.address as Address).catch(() => 0n),
          ])
          return {
            address: token.address,
            symbol: token.symbol,
            triggerSignal: token.triggerSignal,
            deployedAt: token.deployedAt,
            performance: perf,
            pendingRewardsETH: formatEther(rewards),
            claimable: rewards > 0n,
          }
        } catch (err) {
          log.warn({ address: token.address, err }, 'Batch metadata fetch failed for token')
          return { address: token.address, symbol: token.symbol, error: 'Metadata fetch failed' }
        }
      })
    )
    return results
  },

}
