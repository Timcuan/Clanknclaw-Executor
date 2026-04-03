import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const CrosschainThresholdsPolicySchema = z.object({
  minVolume1h: z.number().default(10000),
  minSwaps1h: z.number().int().nonnegative().default(20),
  maxLaneSize: z.number().int().positive().default(25),
  freshnessMinutes: z.number().int().positive().default(90),
  chains: z.array(z.enum(["solana", "bsc"])).default(["solana", "bsc"]),
});

export type CrosschainThresholdsPolicy = z.infer<typeof CrosschainThresholdsPolicySchema>;

const DEFAULT_CROSSCHAIN_THRESHOLDS = CrosschainThresholdsPolicySchema.parse({});

export async function loadCrosschainThresholdsPolicy(
  rootDir = process.cwd(),
): Promise<CrosschainThresholdsPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/crosschain-thresholds.json",
    CrosschainThresholdsPolicySchema,
    DEFAULT_CROSSCHAIN_THRESHOLDS,
  );
}
