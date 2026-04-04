import { z } from "zod";
import { createLogger } from "../logger.js";
import { sourceHealth } from "../source-health.js";
import type { TrendingToken } from "../types.js";

const log = createLogger("screening");
const SOURCE_CACHE_TTL_MS: Record<string, number> = {
  gmgn: 30_000,
  zora: 30_000,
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
  smart_money_count: z.number().optional(),
  whale_count: z.number().optional(),
});

const GmgnResponseSchema = z.object({
  code: z.number(),
  data: z.object({
    rank: z.array(GmgnRankItemSchema).default([]),
  }),
});

const GmgnNewPairItemSchema = z.object({
  chain: z.string(),
  address: z.string(),
  symbol: z.string(),
  name: z.string().optional(),
  open_timestamp: z.number().optional(),
  buy_volume_1h: z.number().default(0),
  sell_volume_1h: z.number().default(0),
  buy_count_1h: z.number().default(0),
  sell_count_1h: z.number().default(0),
  market_cap: z.number().default(0),
  holder_count: z.number().default(0),
  smart_money_count: z.number().optional(),
  whale_count: z.number().optional(),
});

const GmgnNewPairResponseSchema = z.object({
  code: z.number(),
  data: z.array(GmgnNewPairItemSchema).default([]),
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

function parseNumericString(value: string | undefined): number {
  if (value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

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
  chain?: "sol" | "bsc" | "base";
}): { proxyUrl?: string; fallbackLabel?: string; chain?: "sol" | "bsc" | "base" } {
  const result: { proxyUrl?: string; fallbackLabel?: string; chain?: "sol" | "bsc" | "base" } = {};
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
  options?: { proxyUrl?: string; fallbackLabel?: string; chain?: "sol" | "bsc" | "base" },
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
          "GMGN free proxy returned no valid JSON; sniper flow is in low-activity mode",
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
          "GMGN free proxy returned no valid JSON after direct request failure; sniper flow is in low-activity mode",
        );
      } catch (proxyErr) {
        log.info({ err: proxyErr, label: options?.fallbackLabel }, "GMGN CodeTabs fallback failed");
      }
    }
    return { data: null, error };
  }
}

function noteGmgnCooldown(status: number, chain: "sol" | "bsc" | "base", nextRetryAt: number): void {
  setGmgnCooldown(chain, nextRetryAt);
  const logUntil = gmgnCooldownLogUntilByChain.get(chain) ?? 0;
  if (nextRetryAt > logUntil) {
    gmgnCooldownLogUntilByChain.set(chain, nextRetryAt);
    log.info(
      { chain, status, nextRetryAt: new Date(nextRetryAt).toISOString() },
      "GMGN access denied; sniper flow is in low-activity mode during cooldown.",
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
  chain: "sol" | "bsc" | "base",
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
    const reason = !parsed.success
      ? parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
      : `API code=${parsed.data.code}`;
    log.warn({ chain, reason }, "GMGN schema parse failed");
    sourceHealth.markFailure("gmgn", "schema parse failed");
    return [];
  }

  const chainName: TrendingToken["chain"] = chain === "sol" ? "solana" : (chain === "base" ? "base" : "bsc");
  const tokens: TrendingToken[] = parsed.data.data.rank.map((item) => {
    const t: TrendingToken = {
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
    };
    if (item.smart_money_count !== undefined) t.smartWalletCount = item.smart_money_count;
    // Add whale count if available in type/item
    return t;
  });

  sourceHealth.markSuccess("gmgn");
  const ttl = getCacheTtl(tokens[0] ?? {});
  setCachedSource(cacheKey, tokens, ttl);
  return applyGmgnFilters(tokens, opts);
}

export async function fetchGmgnNewPairs(
  chain: "sol" | "bsc" | "base",
  opts?: { minVolume?: number; minHolderCount?: number },
): Promise<TrendingToken[]> {
  if (isGmgnBlocked(chain)) return [];
  const cacheKey = `gmgn-new:${chain}`;
  const cached = getCachedSource(cacheKey);
  if (cached) return applyGmgnFilters(cached, opts);

  sourceHealth.touch("gmgn");
  const baseEndpoint = getGmgnBaseEndpoint();
  const headers = { "User-Agent": getRandomUserAgent() };
  
  try {
    const url = `${baseEndpoint}/defi/quotation/v1/rank/${chain}/new_pair/1h?limit=50&orderby=swaps&direction=desc`;
    const result = await fetchGmgnJson(url, headers, { chain, fallbackLabel: "new_pair" });
    if (result.data) {
      const parsed = GmgnNewPairResponseSchema.safeParse(result.data);
      if (parsed.success && parsed.data.code === 0) {
        const tokens: TrendingToken[] = parsed.data.data.map(item => {
          const t: TrendingToken = {
            chain: (chain === "sol" ? "solana" : (chain === "base" ? "base" : "bsc")) as TrendingToken["chain"],
            address: item.address,
            symbol: item.symbol,
            name: item.name || item.symbol,
            volume1h: item.buy_volume_1h + item.sell_volume_1h,
            swaps1h: item.buy_count_1h + item.sell_count_1h,
            holderCount: item.holder_count,
            marketCap: item.market_cap,
            priceChange1h: 0,
            source: "gmgn",
            isNewLaunch: true,
            signalTimestamp: item.open_timestamp ? item.open_timestamp * 1000 : Date.now(),
          };
          if (item.smart_money_count !== undefined) t.smartWalletCount = item.smart_money_count;
          return t;
        });
        setCachedSource(cacheKey, tokens, 15_000); // Fresh tokens cache faster
        return applyGmgnFilters(tokens, opts);
      }
    }
    return [];
  } catch (err) {
    log.warn({ err, chain }, "GMGN new pairs fetch failed");
    return [];
  }
}

export async function fetchGmgnPumpFun(
  opts?: { minVolume?: number; minHolderCount?: number },
): Promise<TrendingToken[]> {
  const chain = "sol";
  if (isGmgnBlocked(chain)) return [];
  const cacheKey = "gmgn-pump";
  const cached = getCachedSource(cacheKey);
  if (cached) return applyGmgnFilters(cached, opts);

  sourceHealth.touch("gmgn");
  const baseEndpoint = getGmgnBaseEndpoint();
  const headers = { "User-Agent": getRandomUserAgent() };
  
  try {
    // GMGN rank endpoint for pump.fun trending
    const url = `${baseEndpoint}/defi/quotation/v1/rank/sol/pump?limit=50&orderby=swaps&direction=desc`;
    const result = await fetchGmgnJson(url, headers, { chain, fallbackLabel: "pump" });
    if (result.data) {
       // Pump funnel often shares rank schema
       return processGmgnData(result.data, "sol", cacheKey, opts);
    }
    return [];
  } catch (err) {
    log.warn({ err }, "GMGN pump.fun fetch failed");
    return [];
  }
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
  chain: "sol" | "bsc" | "base",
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

export async function fetchTokensBySymbol(symbol: string, chain?: string): Promise<TrendingToken[]> {
  try {
    const targetChain = (chain === 'solana' || chain === 'sol') ? 'sol' : (chain === 'bsc' ? 'bsc' : 'base');
    
    // Fetch top trending tokens from GMGN (1h rank) to search for ticker
    // This removes dependency on DexScreener while covering active tokens.
    const candidates = await fetchGmgnTrending(targetChain, '1h', { minVolume: 100 });
    
    const searchSymbol = symbol.toUpperCase().replace('$', '');
    const matches = candidates.filter(c => 
      c.symbol.toUpperCase() === searchSymbol || 
      c.symbol.toUpperCase().includes(searchSymbol)
    );

    return matches;
  } catch (err) {
    log.error({ err, symbol }, "Failed to search tokens by symbol on GMGN");
    return [];
  }
}

// --- Discovery Engine De-cluttering ---
// GeckoTerminal and DexScreener have been removed from primary flow to prioritize GMGN alpha.
