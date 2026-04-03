import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const SmartWalletEntrySchema = z.object({
  address: z.string(),
  label: z.string(),
  category: z.enum(["base_whale", "sol_influencer", "bsc_whale", "known_deployer"]),
  tags: z.array(z.string()).default([]),
  enabled: z.boolean().default(true),
});

export const SmartWalletsPolicySchema = z.object({
  wallets: z.array(SmartWalletEntrySchema).default([]),
});

export type SmartWalletsPolicy = z.infer<typeof SmartWalletsPolicySchema>;

const DEFAULT_SMART_WALLETS_POLICY = SmartWalletsPolicySchema.parse({});

export async function loadSmartWalletsPolicy(rootDir = process.cwd()): Promise<SmartWalletsPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/smart-wallets.json",
    SmartWalletsPolicySchema,
    DEFAULT_SMART_WALLETS_POLICY,
  );
}
