import { z } from "zod";
import { createLogger } from "../logger.js";
import { sourceHealth } from "../source-health.js";
import type { TrendingToken } from "../types.js";

const log = createLogger("screening");
const SOURCE_CACHE_TTL_MS: Record<string, number> = {
  gmgn: 30_000,
  gecko: 30_000,
  zora: 30_000,
  "dex-boosts": 25_000,
  "dex-profiles": 20_000,
  "dex-token": 20_000,
};

const sourceCache = new Map<string, { expiresAt: number; data: TrendingToken[] }>();

function getCachedSource(key: string): TrendingToken[] | null {
  const cached = sourceCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    sourceCache.delete(key);
    return null;
  }
  return cached.data;
}

export function getCacheTtl(token: { priceChange1h?: number; swaps1h?: number }): number {
  const isPumping = (token.priceChange1h ?? 0) > 20 || (token.swaps1h ?? 0) > 50;
  return isPumping ? 15_000 : 30_000;
}

function setCachedSource(key: string, data: TrendingToken[], ttl?: number): TrendingToken[] {
  const prefix = key.split(":")[0] ?? "dex-token";
  const defaultTtl = SOURCE_CACHE_TTL_MS[prefix] ?? 20_000;
  sourceCache.set(key, {
    expiresAt: Date.now() + (ttl ?? defaultTtl),
    data,
  });
  return data;
}

// --- GMGN ---

const GmgnRankItemSchema = z.object({
  chain: z.string(),
  address: z.string(),
  symbol: z.string(),
  swaps: z.number().default(0),
  volume: z.number().default(0),
  market_cap: z.number().default(0),
  holder_count: z.number().default(0),
  price: z.number().default(0),
});

const GmgnResponseSchema = z.object({
  code: z.number(),
  data: z.object({
    rank: z.array(GmgnRankItemSchema).default([]),
  }),
});

const GMGN_BACKOFF_403_MS = 1 * 60 * 60 * 1000; // 1 hour (was 6h)
const GMGN_BACKOFF_429_MS = 30 * 60 * 1000; // 30 mins

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
];

function getGmgnBackoffMs(status: number): number {
  if (status === 403) return GMGN_BACKOFF_403_MS;
  if (status === 429) return GMGN_BACKOFF_429_MS;
  return 2 * 60 * 1000; // 2 mins for other transient fails
}

export function getRandomUserAgent(): string {
  const agent = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  return agent || USER_AGENTS[0] || "Mozilla/5.0";
}

const gmgnBlockedUntilByChain = new Map<string, number>();
const gmgnCooldownLogUntilByChain = new Map<string, number>();

export function setGmgnCooldown(chain: string, until: number): void {
  gmgnBlockedUntilByChain.set(chain, until);
}

export function isGmgnBlocked(chain: string): boolean {
  return (gmgnBlockedUntilByChain.get(chain) ?? 0) > Date.now();
}

function getGmgnBaseEndpoint(): string {
  return process.env["GMGN_API_ENDPOINT"] || process.env["GMGN_BASE_URL"] || "https://gmgn.ai";
}

async function tryCodeTabsProxy(
  url: string,
  headers: Record<string, string>,
): Promise<unknown | null> {
  const proxyUrl = `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`;
  const proxyRes = await fetch(proxyUrl, {
    headers: { ...headers, Referer: "https://gmgn.ai/" },
    signal: AbortSignal.timeout(20000),
  });
  if (!proxyRes.ok) return null;
  const text = await proxyRes.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function buildGmgnFetchOptions(options: {
  proxyUrl: string | undefined;
  fallbackLabel: string | undefined;
  chain?: "sol" | "bsc";
}): { proxyUrl?: string; fallbackLabel?: string; chain?: "sol" | "bsc" } {
  const result: { proxyUrl?: string; fallbackLabel?: string; chain?: "sol" | "bsc" } = {};
  if (options.proxyUrl !== undefined) result.proxyUrl = options.proxyUrl;
  if (options.fallbackLabel !== undefined) result.fallbackLabel = options.fallbackLabel;
  if (options.chain !== undefined) result.chain = options.chain;
  return result;
}

async function fetchGmgnWithRetry(requestUrl: string, options: RequestInit): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(requestUrl, options);
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        log.warn({ url: requestUrl, err }, "GMGN fetch attempt 1 failed, retrying in 500ms");
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }
  throw lastErr;
}

async function fetchGmgnJson(
  url: string,
  headers: Record<string, string>,
  options?: { proxyUrl?: string; fallbackLabel?: string; chain?: "sol" | "bsc" },
): Promise<{ data: unknown | null; status?: number; error?: unknown }> {
  const proxyUrl = options?.proxyUrl;
  try {
    let requestUrl = url;
    if (proxyUrl?.includes("scraperapi.com")) {
      requestUrl = `${proxyUrl}&url=${encodeURIComponent(url)}`;
    }

    const res = await fetchGmgnWithRetry(requestUrl, {
      headers,
      signal: AbortSignal.timeout(proxyUrl ? 25000 : 10000),
    });

    if (res.ok) {
      return { data: await res.json() };
    }

    if (!proxyUrl) {
      try {
        if (options?.chain) {
          log.info(
            { chain: options.chain },
            `GMGN direct blocked (${res.status}), attempting best-effort free proxy before source-native fallback`,
          );
        }
        const proxied = await tryCodeTabsProxy(url, headers);
        if (proxied !== null) return { data: proxied };
        log.info(
          { chain: options?.chain, label: options?.fallbackLabel },
          "GMGN free proxy returned no valid JSON; degrading to Dexscreener/Gecko fallback path",
        );
      } catch (proxyErr) {
        log.info({ err: proxyErr, label: options?.fallbackLabel }, "GMGN CodeTabs fallback failed");
      }
    }

    return { data: null, status: res.status };
  } catch (error) {
    if (!proxyUrl) {
      try {
        const proxied = await tryCodeTabsProxy(url, headers);
        if (proxied !== null) return { data: proxied };
        log.info(
          { chain: options?.chain, label: options?.fallbackLabel },
          "GMGN free proxy returned no valid JSON after direct request failure; degrading to source-native fallback",
        );
      } catch (proxyErr) {
        log.info({ err: proxyErr, label: options?.fallbackLabel }, "GMGN CodeTabs fallback failed");
      }
    }
    return { data: null, error };
  }
}

function noteGmgnCooldown(status: number, chain: "sol" | "bsc", nextRetryAt: number): void {
  setGmgnCooldown(chain, nextRetryAt);
  const logUntil = gmgnCooldownLogUntilByChain.get(chain) ?? 0;
  if (nextRetryAt > logUntil) {
    gmgnCooldownLogUntilByChain.set(chain, nextRetryAt);
    log.info(
      { chain, status, nextRetryAt: new Date(nextRetryAt).toISOString() },
      "GMGN access denied; using Dexscreener/Gecko fallbacks during cooldown.",
    );
  }
}

function applyGmgnFilters(
  tokens: TrendingToken[],
  opts?: { minVolume?: number; minHolderCount?: number },
): TrendingToken[] {
  let result = tokens;
  const minVol = opts?.minVolume;
  const minHolders = opts?.minHolderCount;
  if (minVol !== undefined) result = result.filter((t) => t.volume1h >= minVol);
  if (minHolders !== undefined) result = result.filter((t) => t.holderCount >= minHolders);
  return result;
}

export async function fetchGmgnTrending(
  chain: "sol" | "bsc",
  interval: "1h" | "6h",
  opts?: { minVolume?: number; minHolderCount?: number },
): Promise<TrendingToken[]> {
  // Respect backoff from prior 403/429
  if (isGmgnBlocked(chain)) {
    sourceHealth.markFailure("gmgn", "cooldown active", gmgnBlockedUntilByChain.get(chain));
    return [];
  }

  const cacheKey = `gmgn:${chain}:${interval}`;
  const cached = getCachedSource(cacheKey);
  if (cached) return applyGmgnFilters(cached, opts);

  sourceHealth.touch("gmgn");

  const apiKey = process.env["GMGN_API_KEY"] || process.env["GMGN_ROUTE_KEY"];
  const proxyUrl = process.env["GMGN_PROXY_URL"];
  const baseEndpoint = getGmgnBaseEndpoint();

  const headers: Record<string, string> = {
    "User-Agent": getRandomUserAgent(),
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: `${baseEndpoint}/`,
    Origin: baseEndpoint,
  };
  if (apiKey) {
    headers["x-api-key"] = apiKey;
    headers["x-route-key"] = apiKey;
  }

  try {
    const url = `${baseEndpoint}/defi/quotation/v1/rank/${chain}/swaps/${interval}?orderby=swaps&direction=desc&limit=100`;
    const result = await fetchGmgnJson(
      url,
      headers,
      buildGmgnFetchOptions({ proxyUrl, fallbackLabel: "rank", chain }),
    );
    if (result.data !== null) {
      return processGmgnData(result.data, chain, cacheKey, opts);
    }

    if (result.status !== undefined) {
      const backoffMs = getGmgnBackoffMs(result.status);
      const nextRetryAt = Date.now() + backoffMs;
      if (result.status === 403 || result.status === 429) {
        noteGmgnCooldown(result.status, chain, nextRetryAt);
      }
      sourceHealth.markFailure("gmgn", `http ${result.status}`, nextRetryAt);
      return [];
    }
    throw result.error;
  } catch (err) {
    log.warn({ err, chain }, "GMGN trending fetch failed");
    sourceHealth.markFailure("gmgn", err instanceof Error ? err.message : "network failure");
    return [];
  }
}

function processGmgnData(
  data: unknown,
  chain: string,
  cacheKey: string,
  opts?: { minVolume?: number; minHolderCount?: number },
): TrendingToken[] {
  const parsed = GmgnResponseSchema.safeParse(data);
  if (!parsed.success || parsed.data.code !== 0) {
    sourceHealth.markFailure("gmgn", "schema parse failed");
    return [];
  }

  const chainName: TrendingToken["chain"] = chain === "sol" ? "solana" : "bsc";
  const tokens: TrendingToken[] = parsed.data.data.rank.map((item) => ({
    chain: chainName,
    address: item.address,
    symbol: item.symbol,
    name: item.symbol,
    volume1h: item.volume,
    swaps1h: item.swaps,
    holderCount: item.holder_count,
    marketCap: item.market_cap,
    priceChange1h: 0,
    source: "gmgn" as const,
  }));

  sourceHealth.markSuccess("gmgn");
  const ttl = getCacheTtl(tokens[0] ?? {});
  setCachedSource(cacheKey, tokens, ttl);
  return applyGmgnFilters(tokens, opts);
}

export function mergeMultiIntervalCandidates(
  tokens1h: TrendingToken[],
  tokens6h: TrendingToken[],
): TrendingToken[] {
  const map = new Map<string, TrendingToken>();

  for (const t of tokens1h) {
    map.set(`${t.chain}:${t.address.toLowerCase()}`, t);
  }

  for (const t of tokens6h) {
    const key = `${t.chain}:${t.address.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      map.set(key, { ...existing, multiInterval: true });
    }
    // Do not add 6h-only tokens — they are lower priority
  }

  return Array.from(map.values());
}

export async function fetchGmgnTrendingMultiInterval(
  chain: "sol" | "bsc",
  opts: { minVolume?: number; minHolderCount?: number } = {},
): Promise<TrendingToken[]> {
  const [tokens1h, tokens6h] = await Promise.all([
    fetchGmgnTrending(chain, "1h", opts),
    fetchGmgnTrending(chain, "6h", opts),
  ]);
  return mergeMultiIntervalCandidates(tokens1h, tokens6h);
}

export async function fetchGmgnTokenData(
  chain: string,
  address: string,
): Promise<TrendingToken | null> {
  const gmgnChain =
    chain === "base" ? "base" : chain === "solana" || chain === "sol" ? "sol" : "bsc";
  const cacheKey = `gmgn-token:${gmgnChain}:${address}`;
  const cached = getCachedSource(cacheKey);
  if (cached !== null) return cached[0] ?? null;

  if (isGmgnBlocked(gmgnChain)) return null;
  sourceHealth.touch("gmgn");

  const baseEndpoint = getGmgnBaseEndpoint();
  const proxyUrl = process.env["GMGN_PROXY_URL"];

  try {
    const url = `${baseEndpoint}/defi/quotation/v1/tokens/${gmgnChain}/${address}`;
    const result = await fetchGmgnJson(
      url,
      { "User-Agent": getRandomUserAgent(), Accept: "application/json" },
      buildGmgnFetchOptions({ proxyUrl, fallbackLabel: "token" }),
    );

    if (result.data === null) {
      if (result.status === 403 || result.status === 429) {
        setGmgnCooldown(gmgnChain, Date.now() + getGmgnBackoffMs(result.status));
      }
      return null;
    }

    const data = result.data as {
      code?: number;
      data?: {
        token?: {
          address: string;
          symbol: string;
          name: string;
          logo?: string;
          volume_1h?: string | number;
          swaps_1h?: string | number;
          holder_count?: string | number;
          market_cap?: string | number;
          price_change_1h?: string | number;
        };
      };
    };
    if (data.code !== 0 || !data.data?.token) return null;

    const t = data.data.token;
    const token: TrendingToken = {
      chain: (gmgnChain === "sol"
        ? "solana"
        : gmgnChain === "base"
          ? "base"
          : "bsc") as TrendingToken["chain"],
      address: t.address,
      symbol: t.symbol,
      name: t.name,
      imageUrl: t.logo,
      description: "",
      volume1h: Number(t.volume_1h || 0),
      swaps1h: Number(t.swaps_1h || 0),
      holderCount: Number(t.holder_count || 0),
      marketCap: Number(t.market_cap || 0),
      priceChange1h: Number(t.price_change_1h || 0),
      source: "gmgn",
    };

    setCachedSource(cacheKey, [token]);
    return token;
  } catch {
    return null;
  }
}

const GeckoPoolSchema = z.object({
  attributes: z.object({
    address: z.string(),
    name: z.string(),
    market_cap_usd: z.string().nullable().optional(),
    fdv_usd: z.string().nullable().optional(),
    volume_usd: z
      .object({
        h1: z.string().nullable().optional(),
        h24: z.string().nullable().optional(),
      })
      .optional(),
    transactions: z
      .object({
        h1: z
          .object({
            buys: z.number().default(0),
            sells: z.number().default(0),
          })
          .optional(),
      })
      .optional(),
  }),
  relationships: z
    .object({
      base_token: z
        .object({
          data: z.object({
            id: z.string(),
          }),
        })
        .optional(),
    })
    .optional(),
});

const GeckoIncludedSchema = z.object({
  id: z.string(),
  type: z.string(),
  attributes: z.object({
    address: z.string().optional(),
    name: z.string().optional(),
    symbol: z.string().optional(),
    image_url: z.string().url().optional(),
  }),
});

const GeckoResponseSchema = z.object({
  data: z.array(GeckoPoolSchema),
  included: z.array(GeckoIncludedSchema).optional(),
});

const ZoraExploreNodeSchema = z.object({
  name: z.string(),
  description: z.string().nullable().optional(),
  address: z.string(),
  symbol: z.string(),
  totalVolume: z.string().optional(),
  volume24h: z.string().optional(),
  marketCap: z.string().optional(),
  createdAt: z.string().optional(),
  chainId: z.number(),
  coinType: z.string().optional(),
});

const ZoraExploreResponseSchema = z.object({
  exploreList: z.object({
    edges: z.array(z.object({ node: ZoraExploreNodeSchema })),
  }),
});

function parseGeckoNumber(value: string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseNumericString(value: string | undefined): number {
  if (value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapGeckoPools(
  pools: z.infer<typeof GeckoPoolSchema>[],
  included: Map<string, z.infer<typeof GeckoIncludedSchema>["attributes"]>,
  chain: "solana" | "bsc" | "base",
): TrendingToken[] {
  const mappedChain: TrendingToken["chain"] = chain === "base" ? "base" : chain;
  const mappedSource: TrendingToken["source"] = chain === "base" ? "base" : "geckoterminal";
  return pools
    .map((pool) => {
      const baseTokenId = pool.relationships?.base_token?.data.id;
      const baseToken = baseTokenId ? included.get(baseTokenId) : undefined;
      const gBuys = pool.attributes.transactions?.h1?.buys ?? 0;
      const gSells = pool.attributes.transactions?.h1?.sells ?? 0;
      const gTotal = gBuys + gSells;
      const buyRatio = gTotal > 0 ? gBuys / gTotal : undefined;
      const h1Vol = parseGeckoNumber(pool.attributes.volume_usd?.h1);
      const h24Vol = parseGeckoNumber(pool.attributes.volume_usd?.h24);
      const volumeVelocity = h24Vol > 0 ? (h1Vol * 24) / h24Vol : undefined;
      return {
        chain: mappedChain,
        address: baseToken?.address ?? pool.attributes.address,
        symbol: baseToken?.symbol ?? pool.attributes.name.split("/")[0]?.trim() ?? "UNKNOWN",
        name: baseToken?.name ?? pool.attributes.name,
        volume1h: h1Vol,
        swaps1h: gTotal,
        holderCount: 0,
        marketCap: Math.max(
          parseGeckoNumber(pool.attributes.market_cap_usd),
          parseGeckoNumber(pool.attributes.fdv_usd),
        ),
        priceChange1h: 0,
        source: mappedSource,
        ...(baseToken?.image_url ? { imageUrl: baseToken.image_url } : {}),
        ...(buyRatio !== undefined ? { buyRatio } : {}),
        ...(volumeVelocity !== undefined ? { volumeVelocity } : {}),
      };
    })
    .filter((token) => token.address.length > 0);
}

export async function fetchGeckoTerminalTrending(
  chain: "solana" | "bsc" | "base",
): Promise<TrendingToken[]> {
  const cacheKey = `gecko:${chain}`;
  const cached = getCachedSource(cacheKey);
  if (cached) return cached;
  sourceHealth.touch("geckoterminal");
  try {
    // Fetch both new_pools (freshness) and trending_pools (momentum) in parallel
    // include=base_token returns token metadata (image_url, symbol, name) in the included array
    const [newPoolsRes, trendingPoolsRes] = await Promise.all([
      fetch(
        `https://api.geckoterminal.com/api/v2/networks/${chain}/new_pools?page=1&include=base_token`,
        {
          signal: AbortSignal.timeout(10000),
        },
      ),
      fetch(
        `https://api.geckoterminal.com/api/v2/networks/${chain}/trending_pools?page=1&include=base_token`,
        {
          signal: AbortSignal.timeout(10000),
        },
      ),
    ]);

    const parseResponse = async (res: Response) => {
      if (!res.ok) return null;
      const parsed = GeckoResponseSchema.safeParse(await res.json());
      return parsed.success ? parsed.data : null;
    };

    const [newData, trendingData] = await Promise.all([
      parseResponse(newPoolsRes),
      parseResponse(trendingPoolsRes),
    ]);

    if (!newData && !trendingData) {
      sourceHealth.markFailure("geckoterminal", `http error on both endpoints`);
      return [];
    }

    const limit = chain === "base" ? 16 : 12;
    const byAddress = new Map<string, TrendingToken>();

    for (const data of [newData, trendingData]) {
      if (!data) continue;
      const included = new Map(
        (data.included ?? []).map((item) => [item.id, item.attributes] as const),
      );
      for (const token of mapGeckoPools(data.data.slice(0, limit), included, chain)) {
        const existing = byAddress.get(token.address);
        // Keep the entry with higher volume1h; if tied, prefer trending (processed second)
        if (!existing || token.volume1h >= existing.volume1h) {
          byAddress.set(token.address, token);
        }
      }
    }

    const tokens = Array.from(byAddress.values());
    sourceHealth.markSuccess("geckoterminal");
    return setCachedSource(cacheKey, tokens);
  } catch (err) {
    log.warn({ err, chain }, "GeckoTerminal trending fetch failed");
    sourceHealth.markFailure(
      "geckoterminal",
      err instanceof Error ? err.message : "network failure",
    );
    return [];
  }
}

export async function fetchZoraBaseActivity(): Promise<TrendingToken[]> {
  const apiKey = process.env["ZORA_API_KEY"];
  if (!apiKey) {
    sourceHealth.markFailure("zora", "missing api key");
    return [];
  }
  const cacheKey = "zora:base";
  const cached = getCachedSource(cacheKey);
  if (cached) return cached;
  sourceHealth.touch("zora");

  const headers = { "api-key": apiKey, "User-Agent": "Mozilla/5.0" };
  const endpoints = [
    "https://api-sdk.zora.engineering/explore?listType=NEW&count=12",
    "https://api-sdk.zora.engineering/explore?listType=TOP_GAINERS&count=12",
  ];

  try {
    const responses = await Promise.all(
      endpoints.map(async (url) => {
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
        if (!response.ok) return null;
        const parsed = ZoraExploreResponseSchema.safeParse(await response.json());
        return parsed.success ? parsed.data : null;
      }),
    );

    const byAddress = new Map<string, TrendingToken>();
    for (const result of responses) {
      if (result === null) continue;
      for (const edge of result.exploreList.edges) {
        const node = edge.node;
        if (node.chainId !== 8453) continue;
        const token: TrendingToken = {
          chain: "base",
          address: node.address,
          symbol: node.symbol,
          name: node.name,
          volume1h: Math.max(
            parseNumericString(node.volume24h),
            parseNumericString(node.totalVolume) / 24,
          ),
          swaps1h: 0,
          holderCount: 0,
          marketCap: parseNumericString(node.marketCap),
          priceChange1h: 0,
          source: "base",
          ...(node.createdAt ? { signalTimestamp: Date.parse(node.createdAt) } : {}),
          themeTags: ["zora", "base_native", "base", "creator_coin"],
        };
        const current = byAddress.get(token.address);
        if (!current || token.volume1h > current.volume1h) {
          byAddress.set(token.address, token);
        }
      }
    }

    const tokens = Array.from(byAddress.values())
      .sort((a, b) => b.volume1h - a.volume1h)
      .slice(0, 12);
    sourceHealth.markSuccess("zora");
    return setCachedSource(cacheKey, tokens);
  } catch (err) {
    sourceHealth.markFailure("zora", err instanceof Error ? err.message : "network failure");
    log.warn({ err }, "Zora base activity fetch failed");
    return [];
  }
}

// --- Dexscreener ---

const DEX_BASE = "https://api.dexscreener.com";

const DexBoostItemSchema = z.object({
  chainId: z.string(),
  tokenAddress: z.string(),
  totalAmount: z.number(),
});

const DexPairSchema = z.object({
  chainId: z.string(),
  baseToken: z.object({ address: z.string(), name: z.string(), symbol: z.string() }),
  volume: z.object({ h1: z.number().default(0), h24: z.number().default(0) }),
  txns: z
    .object({
      h1: z.object({ buys: z.number().default(0), sells: z.number().default(0) }).optional(),
    })
    .optional(),
  priceChange: z.object({ h1: z.number().optional() }).optional(),
  liquidity: z.object({ usd: z.number().default(0) }).optional(),
  fdv: z.number().default(0),
  info: z
    .object({
      imageUrl: z.string().url().optional(),
      description: z.string().optional(),
      socials: z
        .array(z.object({ type: z.string().optional(), url: z.string().url().optional() }))
        .optional(),
    })
    .optional(),
});

function computeDexSignals(pair: z.infer<typeof DexPairSchema>): {
  buyRatio?: number;
  volumeVelocity?: number;
} {
  const buys = pair.txns?.h1?.buys ?? 0;
  const sells = pair.txns?.h1?.sells ?? 0;
  const total = buys + sells;
  const buyRatio = total > 0 ? buys / total : undefined;
  const h1 = pair.volume.h1;
  const h24 = pair.volume.h24;
  const volumeVelocity = h24 > 0 ? (h1 * 24) / h24 : undefined;
  return {
    ...(buyRatio !== undefined ? { buyRatio } : {}),
    ...(volumeVelocity !== undefined ? { volumeVelocity } : {}),
  };
}

// API returns array directly (no wrapper object)
const DexTokenResponseSchema = z.array(DexPairSchema);

export async function fetchDexscreenerBoosts(
  chain: "solana" | "bsc" | "base",
): Promise<TrendingToken[]> {
  const cacheKey = `dex-boosts:${chain}`;
  const cached = getCachedSource(cacheKey);
  if (cached) return cached;
  sourceHealth.touch("dexscreener");
  let boosts: z.infer<typeof DexBoostItemSchema>[] = [];
  try {
    const res = await fetch(`${DEX_BASE}/token-boosts/top/v1`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      sourceHealth.markFailure("dexscreener", `http ${res.status}`);
      return [];
    }
    const parsed = z.array(DexBoostItemSchema).safeParse(await res.json());
    if (!parsed.success) {
      sourceHealth.markFailure("dexscreener", "schema parse failed");
      return [];
    }
    boosts = parsed.data.filter((b) => b.chainId === chain).slice(0, chain === "base" ? 28 : 20);
  } catch (err) {
    log.warn({ err }, "Dexscreener boosts fetch failed");
    sourceHealth.markFailure("dexscreener", err instanceof Error ? err.message : "network failure");
    return [];
  }

  const tokenResults = await Promise.all(
    boosts.map(async (boost) => {
      try {
        const res = await fetch(`${DEX_BASE}/tokens/v1/${chain}/${boost.tokenAddress}`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return null;
        const parsed = DexTokenResponseSchema.safeParse(await res.json());
        if (!parsed.success || !parsed.data.length) return null;
        const pair = parsed.data[0];
        if (!pair) return null;
        const signals = computeDexSignals(pair);
        return {
          chain,
          address: boost.tokenAddress,
          symbol: pair.baseToken.symbol,
          name: pair.baseToken.name,
          volume1h: pair.volume.h1,
          swaps1h: (pair.txns?.h1?.buys ?? 0) + (pair.txns?.h1?.sells ?? 0),
          holderCount: 0,
          marketCap: pair.fdv,
          priceChange1h: pair.priceChange?.h1 ?? 0,
          source: "dexscreener" as const,
          ...(pair.info?.imageUrl ? { imageUrl: pair.info.imageUrl } : {}),
          ...signals,
        } as TrendingToken;
      } catch {
        return null;
      }
    }),
  );
  const results = tokenResults.filter((t): t is TrendingToken => t !== null);
  sourceHealth.markSuccess("dexscreener");
  return setCachedSource(cacheKey, results);
}

const DexProfileSchema = z.object({
  chainId: z.string(),
  tokenAddress: z.string(),
});

export async function fetchDexscreenerLatestProfiles(
  chain: "solana" | "bsc" | "base",
): Promise<TrendingToken[]> {
  const cacheKey = `dex-profiles:${chain}`;
  const cached = getCachedSource(cacheKey);
  if (cached) return cached;
  sourceHealth.touch("dexscreener");
  let profiles: z.infer<typeof DexProfileSchema>[] = [];
  try {
    const res = await fetch(`${DEX_BASE}/token-profiles/latest/v1`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      sourceHealth.markFailure("dexscreener", `http ${res.status}`);
      return [];
    }
    const parsed = z.array(DexProfileSchema).safeParse(await res.json());
    if (!parsed.success) {
      sourceHealth.markFailure("dexscreener", "schema parse failed");
      return [];
    }
    profiles = parsed.data.filter((p) => p.chainId === chain).slice(0, chain === "base" ? 20 : 10);
  } catch (err) {
    log.warn({ err }, "Dexscreener profiles fetch failed");
    sourceHealth.markFailure("dexscreener", err instanceof Error ? err.message : "network failure");
    return [];
  }

  const results: TrendingToken[] = [];
  for (const profile of profiles) {
    try {
      const res = await fetch(`${DEX_BASE}/tokens/v1/${chain}/${profile.tokenAddress}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const parsed = DexTokenResponseSchema.safeParse(await res.json());
      if (!parsed.success || !parsed.data.length) continue;
      const pair = parsed.data[0];
      if (!pair) continue;
      const swaps1h = (pair.txns?.h1?.buys ?? 0) + (pair.txns?.h1?.sells ?? 0);
      const minVolume = chain === "base" ? 300 : 1000;
      const minSwaps = chain === "base" ? 6 : 0;
      if (pair.volume.h1 < minVolume && swaps1h < minSwaps) continue;
      const signals = computeDexSignals(pair);
      results.push({
        chain,
        address: profile.tokenAddress,
        symbol: pair.baseToken.symbol,
        name: pair.baseToken.name,
        volume1h: pair.volume.h1,
        swaps1h,
        holderCount: 0,
        marketCap: pair.fdv,
        priceChange1h: pair.priceChange?.h1 ?? 0,
        source: chain === "base" ? "base" : "dexscreener",
        ...(pair.info?.imageUrl ? { imageUrl: pair.info.imageUrl } : {}),
        ...signals,
      });
    } catch {}
  }
  sourceHealth.markSuccess("dexscreener");
  return setCachedSource(cacheKey, results);
}

export async function fetchDexscreenerTokenData(
  chain: string,
  address: string,
): Promise<TrendingToken | null> {
  const cacheKey = `dex-token:${chain}:${address}`;
  const cached = getCachedSource(cacheKey);
  if (cached !== null) return cached[0] ?? null;
  sourceHealth.touch("dexscreener");
  try {
    const res = await fetch(`${DEX_BASE}/tokens/v1/${chain}/${address}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      sourceHealth.markFailure("dexscreener", `http ${res.status}`);
      return null;
    }
    const parsed = DexTokenResponseSchema.safeParse(await res.json());
    if (!parsed.success || !parsed.data.length) {
      sourceHealth.markFailure("dexscreener", "schema parse failed");
      return null;
    }
    const pair = parsed.data[0];
    if (!pair) return null;
    const signals = computeDexSignals(pair);
    const token: TrendingToken = {
      chain: chain as TrendingToken["chain"],
      address,
      symbol: pair.baseToken.symbol,
      name: pair.baseToken.name,
      volume1h: pair.volume.h1,
      swaps1h: (pair.txns?.h1?.buys ?? 0) + (pair.txns?.h1?.sells ?? 0),
      holderCount: 0,
      marketCap: pair.fdv,
      priceChange1h: pair.priceChange?.h1 ?? 0,
      source: "dexscreener",
      ...(pair.info?.imageUrl ? { imageUrl: pair.info.imageUrl } : {}),
      description: pair.info?.description,
      socialLinks: pair.info?.socials
        ? {
            website: pair.info.socials.find((s) => s.type === "website")?.url,
            twitter: pair.info.socials.find((s) => s.type === "twitter")?.url,
            telegram: pair.info.socials.find((s) => s.type === "telegram")?.url,
          }
        : undefined,
      ...signals,
    };
    sourceHealth.markSuccess("dexscreener");
    setCachedSource(cacheKey, [token]);
    return token;
  } catch {
    sourceHealth.markFailure("dexscreener", "network failure");
    return null;
  }
}
