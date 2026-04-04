import type { TrackedWallet, TrendingToken } from "../../types.js";

const SUPPORTED_BASE_FACTORIES = ["bankr", "clanker", "zora", "doppler", "virtual"] as const;
const BURST_MIN_VOLUME_1H = 8_000;
const BURST_MIN_SWAPS_1H = 18;

export function hasSupportedFactoryTag(token: TrendingToken): boolean {
  const tags = new Set((token.themeTags ?? []).map((tag) => tag.toLowerCase()));
  return SUPPORTED_BASE_FACTORIES.some((factory) => tags.has(factory));
}

export function hasVolumeBurst(token: TrendingToken): boolean {
  return token.volume1h >= BURST_MIN_VOLUME_1H && token.swaps1h >= BURST_MIN_SWAPS_1H;
}

export function getSmartWalletMatches(token: TrendingToken, wallets: TrackedWallet[]): string[] {
  const tags = new Set((token.themeTags ?? []).map((tag) => tag.toLowerCase()));
  const evidence = new Set((token.originEvidence ?? []).map((item) => item.toLowerCase()));
  return wallets
    .filter((wallet) => {
      const address = wallet.address.toLowerCase();
      return (
        tags.has(`wallet:${address}`) ||
        tags.has(`smart_wallet:${address}`) ||
        evidence.has(`wallet:${address}`) ||
        evidence.has(address)
      );
    })
    .map((wallet) => wallet.label);
}

export function hasSmartWalletEvidence(token: TrendingToken, wallets: TrackedWallet[]): boolean {
  return getSmartWalletMatches(token, wallets).length > 0;
}

export function isExplicitXTagged(token: TrendingToken): boolean {
  const tags = new Set((token.themeTags ?? []).map((tag) => tag.toLowerCase()));
  const evidence = new Set((token.originEvidence ?? []).map((item) => item.toLowerCase()));
  return (
    tags.has("x_tag_bankr") ||
    tags.has("x_tag_clanker") ||
    tags.has("bankrbot") ||
    tags.has("clankerdeploy") ||
    evidence.has("x_tag_bankr") ||
    evidence.has("x_tag_clanker") ||
    evidence.has("bankrbot") ||
    evidence.has("clankerdeploy")
  );
}
