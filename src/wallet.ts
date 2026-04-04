import type { Address, PublicClient, WalletClient } from "viem";
import { createPublicClient, createWalletClient, fallback, formatEther, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { z } from "zod";
import { loadRuntimeOverridesSync } from "./config/runtime-overrides.js";

const CoinbaseRatesSchema = z.object({
  data: z.object({
    currency: z.string(),
    rates: z.object({
      USD: z.string(),
    }),
  }),
});

function buildTransport() {
  const primary = process.env["ALCHEMY_RPC"];
  const secondary = process.env["QUICKNODE_RPC"];
  const urls = [primary, secondary].filter(Boolean) as string[];
  if (urls.length === 0) throw new Error("No RPC URL configured in ALCHEMY_RPC or QUICKNODE_RPC");
  const transports = urls.map((url) => http(url));
  if (transports.length > 1) return fallback(transports);
  // Safe: urls.length === 0 guard above ensures at least one transport exists
  // biome-ignore lint/style/noNonNullAssertion: guarded by urls.length check above
  return transports[0]!;
}

function readWalletOverridesSync(): { signerPrivateKey?: `0x${string}` } {
  try {
    const overrides = loadRuntimeOverridesSync();
    if (typeof overrides.walletOverrides?.signerPrivateKey === "string") {
      return { signerPrivateKey: overrides.walletOverrides.signerPrivateKey as `0x${string}` };
    }
  } catch {
    // ignore missing/invalid config here and fall back to env
  }
  return {};
}

function getActivePrivateKey(): `0x${string}` {
  const override = readWalletOverridesSync().signerPrivateKey;
  const pk = override ?? process.env["PRIVATE_KEY"];
  if (!pk) throw new Error("PRIVATE_KEY not set");
  return pk as `0x${string}`;
}

export function getSignerWallet(): Address {
  return privateKeyToAccount(getActivePrivateKey()).address as Address;
}

export function getCanonicalOurWallet(): Address {
  const addr = process.env["OUR_WALLET"];
  if (!addr) throw new Error("OUR_WALLET not set");
  if (!isAddress(addr)) throw new Error(`Invalid wallet address: ${addr}`);
  return addr;
}

export function getPublicClient(): PublicClient {
  return createPublicClient({ chain: base, transport: buildTransport() }) as PublicClient;
}

export function getWalletClient(): WalletClient {
  const account = privateKeyToAccount(getActivePrivateKey());
  return createWalletClient({ account, chain: base, transport: buildTransport() }) as WalletClient;
}

export async function getEthBalance(address: Address): Promise<string> {
  const client = getPublicClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const balance = await client.getBalance({ address });
      return formatEther(balance);
    } catch (err) {
      if (attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw new Error("unreachable");
}

export async function getEthUsdPrice(): Promise<number | null> {
  try {
    const response = await fetch("https://api.coinbase.com/v2/exchange-rates?currency=ETH", {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const parsed = CoinbaseRatesSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    const usd = Number(parsed.data.data.rates.USD);
    return Number.isFinite(usd) ? usd : null;
  } catch {
    return null;
  }
}

export async function getWalletBalanceSummary(address: Address): Promise<{
  address: Address;
  balanceETH: string;
  balanceUSD: number | null;
  ethUsdPrice: number | null;
}> {
  const [balanceETH, ethUsdPrice] = await Promise.all([
    getEthBalance(address),
    getEthUsdPrice(),
  ]);
  const balanceUSD =
    ethUsdPrice === null ? null : Number((Number(balanceETH) * ethUsdPrice).toFixed(2));

  return {
    address,
    balanceETH,
    balanceUSD,
    ethUsdPrice,
  };
}

export function getOurWallet(): Address {
  return getCanonicalOurWallet();
}
