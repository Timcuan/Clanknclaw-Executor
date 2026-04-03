import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const RelayPolicySchema = z.object({
  enabled: z.boolean().default(true),
  timeoutMs: z.number().int().positive().default(3500),
  laneFallback: z.object({
    baseSignals: z.boolean().default(true),
    crosschainTrending1h: z.boolean().default(true),
    copycatMirrorCandidates: z.boolean().default(true),
  }).default(() => ({
    baseSignals: true,
    crosschainTrending1h: true,
    copycatMirrorCandidates: true,
  })),
});

export type RelayPolicy = z.infer<typeof RelayPolicySchema>;

const DEFAULT_RELAY_POLICY = RelayPolicySchema.parse({});

export async function loadRelayPolicy(rootDir = process.cwd()): Promise<RelayPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/relay-policy.json",
    RelayPolicySchema,
    DEFAULT_RELAY_POLICY,
  );
}
