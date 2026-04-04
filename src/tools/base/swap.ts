import type { Address } from "viem";
import { parseAbi } from "viem";
import { base } from "viem/chains";
import { createLogger } from "../../logger.js";
import { getCanonicalOurWallet, getPublicClient, getWalletClient } from "../../wallet.js";

const log = createLogger("swap");

const SWAP_ROUTER_ADDRESS = "0x2626664c2603336E57B271c5C0b26F421741e481";
const WETH_ADDRESS = "0x4200000000000000000000000000000000000006";

const SWAP_ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)",
]);

const ERC20_ABI = parseAbi([
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function balanceOf(address account) external view returns (uint256)",
]);

export async function swapEthForToken(
  tokenAddress: Address,
  amountEth: bigint,
  options: { slippagePercent?: number; fee?: number; maxPriorityFeeGwei?: number } = {},
): Promise<`0x${string}`> {
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();
  const ourWallet = getCanonicalOurWallet();

  const fee = options.fee ?? 10000; // default 1% for Clanker
  const _slippage = options.slippagePercent ?? 5;

  log.info({ tokenAddress, amountEth: amountEth.toString() }, "Swapping ETH for Token");

  const { request } = await publicClient.simulateContract({
    chain: base,
    address: SWAP_ROUTER_ADDRESS,
    abi: SWAP_ROUTER_ABI,
    functionName: "exactInputSingle",
    args: [
      {
        tokenIn: WETH_ADDRESS,
        tokenOut: tokenAddress,
        fee,
        recipient: ourWallet,
        amountIn: amountEth,
        amountOutMinimum: 0n,
        sqrtPriceLimitX96: 0n,
      },
    ],
    value: amountEth,
    account: ourWallet,
  });

  const priorityFee = options.maxPriorityFeeGwei
    ? BigInt(Math.floor(options.maxPriorityFeeGwei * 1e9))
    : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return walletClient.writeContract({
    ...(request as any),
    maxPriorityFeePerGas: priorityFee,
  });
}

export async function swapTokenForEth(
  tokenAddress: Address,
  amountToken: bigint,
  options: { slippagePercent?: number; fee?: number; maxPriorityFeeGwei?: number } = {},
): Promise<`0x${string}`> {
  const publicClient = getPublicClient();
  const walletClient = getWalletClient();
  const ourWallet = getCanonicalOurWallet();

  const fee = options.fee ?? 10000;
  log.info({ tokenAddress, amountToken: amountToken.toString() }, "Swapping Token for ETH");

  // Approve
  const approveHash = await walletClient.writeContract({
    chain: base,
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: "approve",
    args: [SWAP_ROUTER_ADDRESS, amountToken],
    account: ourWallet,
  });
  await publicClient.waitForTransactionReceipt({ hash: approveHash });

  const { request } = await publicClient.simulateContract({
    chain: base,
    address: SWAP_ROUTER_ADDRESS,
    abi: SWAP_ROUTER_ABI,
    functionName: "exactInputSingle",
    args: [
      {
        tokenIn: tokenAddress,
        tokenOut: WETH_ADDRESS,
        fee,
        recipient: ourWallet,
        amountIn: amountToken,
        amountOutMinimum: 0n,
        sqrtPriceLimitX96: 0n,
      },
    ],
    account: ourWallet,
  });

  return walletClient.writeContract({
    ...request,
  });
}
