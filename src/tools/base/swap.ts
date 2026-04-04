import { parseAbi } from 'viem'
import { getPublicClient, getWalletClient, getCanonicalOurWallet } from '../../wallet.js'
import type { Address } from 'viem'
import { createLogger } from '../../logger.js'

const log = createLogger('swap')

const SWAP_ROUTER_ADDRESS = '0x2626664c2603336E57B271c5C0b26F421741e481'
const WETH_ADDRESS = '0x4200000000000000000000000000000000000006'

const SWAP_ROUTER_ABI = parseAbi([
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)',
])

const ERC20_ABI = parseAbi([
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function balanceOf(address account) external view returns (uint256)',
])

export async function swapEthForToken(
  tokenAddress: Address,
  amountEth: bigint,
  options: { slippagePercent?: number; fee?: number; maxPriorityFeeGwei?: number } = {}
): Promise<`0x${string}`> {
  const publicClient = getPublicClient()
  const walletClient = getWalletClient()
  const ourWallet = getCanonicalOurWallet()

  const fee = options.fee ?? 10000 // default 1% for Clanker
  const _slippage = options.slippagePercent ?? 5

  log.info({ tokenAddress, amountEth: amountEth.toString() }, 'Swapping ETH for Token')

  // biome-ignore lint/suspicious/noExplicitAny: viem strict types for generic clients
  const { request } = await (publicClient as any).simulateContract({
    address: SWAP_ROUTER_ADDRESS,
    abi: SWAP_ROUTER_ABI,
    functionName: 'exactInputSingle',
    args: [{
      tokenIn: WETH_ADDRESS,
      tokenOut: tokenAddress,
      fee,
      recipient: ourWallet,
      amountIn: amountEth,
      amountOutMinimum: 0n, 
      sqrtPriceLimitX96: 0n,
    }],
    value: amountEth,
    account: ourWallet,
  })

  const priorityFee = options.maxPriorityFeeGwei 
    ? BigInt(Math.floor(options.maxPriorityFeeGwei * 1e9)) 
    : undefined

  // biome-ignore lint/suspicious/noExplicitAny: viem strict types for generic clients
  return (walletClient as any).writeContract({
    ...request,
    maxPriorityFeePerGas: priorityFee
  })
}

export async function swapTokenForEth(
  tokenAddress: Address,
  amountToken: bigint,
  options: { slippagePercent?: number; fee?: number; maxPriorityFeeGwei?: number } = {}
): Promise<`0x${string}`> {
  const publicClient = getPublicClient()
  const walletClient = getWalletClient()
  const ourWallet = getCanonicalOurWallet()

  const fee = options.fee ?? 10000
  log.info({ tokenAddress, amountToken: amountToken.toString() }, 'Swapping Token for ETH')

  // Approve
  // biome-ignore lint/suspicious/noExplicitAny: viem strict types for generic clients
  const approveHash = await (walletClient as any).writeContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [SWAP_ROUTER_ADDRESS, amountToken],
    account: ourWallet,
  })
  // biome-ignore lint/suspicious/noExplicitAny: viem strict types for generic clients
  await (publicClient as any).waitForTransactionReceipt({ hash: approveHash })

  // biome-ignore lint/suspicious/noExplicitAny: viem strict types for generic clients
  const { request } = await (publicClient as any).simulateContract({
    address: SWAP_ROUTER_ADDRESS,
    abi: SWAP_ROUTER_ABI,
    functionName: 'exactInputSingle',
    args: [{
      tokenIn: tokenAddress,
      tokenOut: WETH_ADDRESS,
      fee,
      recipient: ourWallet,
      amountIn: amountToken,
      amountOutMinimum: 0n,
      sqrtPriceLimitX96: 0n,
    }],
    account: ourWallet,
  })

  // biome-ignore lint/suspicious/noExplicitAny: viem strict types for generic clients
  return (walletClient as any).writeContract(request)
}
