import { z } from "zod";

export const RelaySourceStatusSchema = z.enum(["idle", "healthy", "degraded", "cooldown"]);

export const RelaySourceHealthSchema = z.object({
  gmgn: RelaySourceStatusSchema,
  twitter: RelaySourceStatusSchema,
  farcaster: RelaySourceStatusSchema,
});

export const RelayCandidateSchema = z.object({
  chain: z.enum(["solana", "bsc", "base"]),
  address: z.string().min(1),
  symbol: z.string().min(1),
  name: z.string().min(1),
  volume1h: z.number(),
  swaps1h: z.number(),
  holderCount: z.number(),
  marketCap: z.number(),
  priceChange1h: z.number(),
  source: z.enum(["twitter", "base", "gmgn", "pumpfun"]),
  originEvidence: z.array(z.string()).optional(),
  themeTags: z.array(z.string()).optional(),
  signalTimestamp: z.number().optional(),
  imageUrl: z.string().optional(),
  description: z.string().optional(),
  socialLinks: z
    .object({
      website: z.string().optional(),
      twitter: z.string().optional(),
      telegram: z.string().optional(),
    })
    .optional(),
});

export const RelayResponseSchema = z.object({
  version: z.literal(1),
  generatedAt: z.number(),
  expiresAt: z.number(),
  collector: z.string().min(1),
  sourceHealth: RelaySourceHealthSchema,
  candidates: z.array(RelayCandidateSchema),
  socialSignals: z.array(RelayCandidateSchema).optional(),
});

export type RelaySourceStatus = z.infer<typeof RelaySourceStatusSchema>;
export type RelaySourceHealth = z.infer<typeof RelaySourceHealthSchema>;
export type RelayCandidate = z.infer<typeof RelayCandidateSchema>;
export type RelayResponse = z.infer<typeof RelayResponseSchema>;
export type RelayFreshnessState = "fresh" | "soft-stale" | "stale";

export function getRelayFreshnessState(
  payload: Pick<RelayResponse, "expiresAt">,
  now = Date.now(),
  gracePeriodMs = 60_000,
): RelayFreshnessState {
  if (payload.expiresAt > now) return "fresh";
  if (payload.expiresAt + gracePeriodMs > now) return "soft-stale";
  return "stale";
}

export function parseRelayPayload(raw: unknown): RelayResponse {
  return RelayResponseSchema.parse(raw);
}

export function parseFreshRelayPayload(
  raw: unknown, 
  now = Date.now(),
  gracePeriodMs = 60_000,
): RelayResponse {
  const payload = parseRelayPayload(raw);
  const state = getRelayFreshnessState(payload, now, gracePeriodMs);
  if (state === "stale") {
    throw new Error("Relay payload is stale");
  }
  return payload;
}
