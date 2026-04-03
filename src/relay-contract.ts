import { z } from "zod";

export const RelaySourceStatusSchema = z.enum(["idle", "healthy", "degraded", "cooldown"]);

export const RelaySourceHealthSchema = z.object({
  gmgn: RelaySourceStatusSchema,
  dexscreener: RelaySourceStatusSchema,
  geckoterminal: RelaySourceStatusSchema,
  twitter: RelaySourceStatusSchema,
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
  source: z.enum(["dexscreener", "geckoterminal", "twitter", "base", "gmgn", "pumpfun"]),
  originEvidence: z.array(z.string()).optional(),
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
});

export type RelaySourceStatus = z.infer<typeof RelaySourceStatusSchema>;
export type RelaySourceHealth = z.infer<typeof RelaySourceHealthSchema>;
export type RelayCandidate = z.infer<typeof RelayCandidateSchema>;
export type RelayResponse = z.infer<typeof RelayResponseSchema>;
export type RelayFreshnessState = "fresh" | "stale";

export function getRelayFreshnessState(
  payload: Pick<RelayResponse, "expiresAt">,
  now = Date.now(),
): RelayFreshnessState {
  return payload.expiresAt > now ? "fresh" : "stale";
}

export function parseRelayPayload(raw: unknown): RelayResponse {
  return RelayResponseSchema.parse(raw);
}

export function parseFreshRelayPayload(raw: unknown, now = Date.now()): RelayResponse {
  const payload = parseRelayPayload(raw);
  if (getRelayFreshnessState(payload, now) === "stale") {
    throw new Error("Relay payload is stale");
  }
  return payload;
}
