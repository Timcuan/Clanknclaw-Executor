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
}

function isTruthyFlag(value: string | undefined): boolean {
  if (!value) return false;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function getTimeoutMs(env: EnvLike): number {
  const raw = env["EXECUTOR_RELAY_TIMEOUT_MS"];
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 4_000;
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
  const headers: Record<string, string> = { Accept: "application/json" };
  const relayKey = env["EXECUTOR_RELAY_KEY"]?.trim();
  if (relayKey) headers["x-executor-relay-key"] = relayKey;

  try {
    const response = await fetchImpl(relayUrl, {
      headers,
      signal: AbortSignal.timeout(getTimeoutMs(env)),
    });

    if (!response.ok) {
      return {
        status: "http_error",
        payload: null,
        error: response.text ? await response.text() : `Relay HTTP ${response.status ?? 0}`,
        ...(response.status !== undefined ? { httpStatus: response.status } : {}),
      };
    }

    const raw = response.json ? await response.json() : null;
    try {
      const payload = parseFreshRelayPayload(raw, now);
      return { status: "success", payload, error: null };
    } catch (error) {
      const message = normalizeErrorMessage(error);
      return {
        status: /stale/i.test(message) ? "stale" : "invalid_payload",
        payload: null,
        error: message,
      };
    }
  } catch (error) {
    return {
      status: "network_error",
      payload: null,
      error: normalizeErrorMessage(error),
    };
  }
}
