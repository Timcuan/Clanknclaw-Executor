import { parseFreshRelayPayload, type RelayResponse } from "./relay-contract.js";

type EnvLike = Record<string, string | undefined>;

export type RelayFetchStatus =
  | "disabled"
  | "success"
  | "stale"
  | "http_error"
  | "network_error"
  | "invalid_payload";

export interface RelayFetchResult {
  status: RelayFetchStatus;
  payload: RelayResponse | null;
  error: string | null;
  httpStatus?: number;
  latencyMs?: number;
  isSoftStale?: boolean;
}

interface FetchLikeResponse {
  ok: boolean;
  status?: number;
  json?: () => Promise<unknown>;
  text?: () => Promise<string>;
}

type FetchLike = (input: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<FetchLikeResponse>;

interface FetchRelayShortlistOptions {
  env?: EnvLike;
  fetchImpl?: FetchLike;
  now?: number;
  gracePeriodMs?: number;
}

function isTruthyFlag(value: string | undefined): boolean {
  if (!value) return false;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function getTimeoutMs(env: EnvLike, attempt: number): number {
  if (attempt === 0) {
    const custom = env["EXECUTOR_RELAY_INITIAL_TIMEOUT_MS"];
    return custom ? Number(custom) : 3_000; // 3s aggressive initial
  }
  const raw = env["EXECUTOR_RELAY_TIMEOUT_MS"];
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 6_000;
}

export function isRelayEnabled(env: EnvLike = process.env): boolean {
  const url = env["EXECUTOR_RELAY_URL"]?.trim();
  if (!url) return false;
  return isTruthyFlag(env["EXECUTOR_RELAY_ENABLED"]);
}

function normalizeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isRetryableStatus(status: number | undefined): boolean {
  if (status === undefined) return true; // network error
  if (status >= 500) return true;
  return false; // 4xx are not retryable
}

export async function fetchRelayShortlist(
  options: FetchRelayShortlistOptions = {},
): Promise<RelayFetchResult> {
  const env = options.env ?? process.env;
  if (!isRelayEnabled(env)) {
    return { status: "disabled", payload: null, error: null };
  }

  const relayUrl = env["EXECUTOR_RELAY_URL"];
  if (!relayUrl) {
    return { status: "disabled", payload: null, error: null };
  }

  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);
  const now = options.now ?? Date.now();
  const gracePeriodMs = options.gracePeriodMs ?? 60_000;
  const headers: Record<string, string> = { Accept: "application/json" };
  const relayKey = env["EXECUTOR_RELAY_KEY"]?.trim();
  if (relayKey) headers["x-executor-relay-key"] = relayKey;

  const MAX_RETRIES = 2;
  let lastResult: RelayFetchResult | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 200 * 2 ** (attempt - 1))); // 200ms, 400ms
    }

    const start = performance.now();
    try {
      const response = await fetchImpl(relayUrl, {
        headers,
        signal: AbortSignal.timeout(getTimeoutMs(env, attempt)),
      });

      if (!response.ok) {
        lastResult = {
          status: "http_error",
          payload: null,
          error: response.text ? await response.text() : `Relay HTTP ${response.status ?? 0}`,
          ...(response.status !== undefined ? { httpStatus: response.status } : {}),
          latencyMs: Math.round(performance.now() - start),
        };
        // Only retry on 5xx
        if (!isRetryableStatus(response.status)) break;
        continue;
      }

      const raw = response.json ? await response.json() : null;
      const latencyMs = Math.round(performance.now() - start);
      try {
        const payload = parseFreshRelayPayload(raw, now, gracePeriodMs);
        const expiresAt = payload.expiresAt;
        const isSoftStale = expiresAt <= now;

        return { 
          status: "success", 
          payload, 
          error: null, 
          latencyMs,
          isSoftStale 
        };
      } catch (error) {
        const message = normalizeErrorMessage(error);
        return {
          status: /stale/i.test(message) ? "stale" : "invalid_payload",
          payload: null,
          error: message,
          latencyMs,
        };
      }
    } catch (error) {
      lastResult = {
        status: "network_error",
        payload: null,
        error: normalizeErrorMessage(error),
        latencyMs: Math.round(performance.now() - start),
      };
      // Network errors are retryable
    }
  }

  return lastResult ?? { status: "network_error", payload: null, error: "Unknown error" };
}

export async function fetchRelayConfig(
  options: { env?: EnvLike; fetchImpl?: FetchLike; path?: string } = {},
): Promise<Record<string, string> | null> {
  const env = options.env ?? process.env;
  const url = env["EXECUTOR_RELAY_URL"]?.trim();
  if (!url) return null;

  // Derive config URL (e.g. swap /shortlist for /config if it looks like a path)
  const configUrl = options.path
    ? new URL(options.path, url).toString()
    : url.replace(/\/shortlist$/, "/config");

  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);
  const headers: Record<string, string> = { Accept: "application/json" };
  const relayKey = env["EXECUTOR_RELAY_KEY"]?.trim();
  if (relayKey) headers["x-executor-relay-key"] = relayKey;

  try {
    const response = await fetchImpl(configUrl, {
      headers,
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) return null;
    const raw = response.json ? await response.json() : null;
    if (raw && typeof raw === "object") {
      return raw as Record<string, string>;
    }
    return null;
  } catch {
    return null;
  }
}
