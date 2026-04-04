import { readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import path from "node:path";
import { z } from "zod";

function assertSafePath(rootDir: string): void {
  const resolved = path.resolve(rootDir);
  const projectRoot = path.resolve(process.cwd());
  
  // allow temp directories used by testing mkdtemp
  if (process.env['VITEST'] && (resolved.startsWith('/var/') || resolved.startsWith('/tmp/') || resolved.startsWith('/private/'))) {
    return;
  }
  
  if (!resolved.startsWith(projectRoot)) {
    throw new Error(`Unsafe path: rootDir "${rootDir}" resolves outside project root`);
  }
}

const StaticFeesOverrideSchema = z.object({
  type: z.literal("static"),
  clankerFeePercent: z.number().min(0).max(100),
  pairedFeePercent: z.number().min(0).max(100),
});

const DynamicFeesOverrideSchema = z
  .object({
    type: z.literal("dynamic"),
    minFeePercent: z.number().min(1).max(10),
    maxFeePercent: z.number().min(1).max(10),
  })
  .refine((d) => d.minFeePercent <= d.maxFeePercent, {
    message: "minFeePercent must be ≤ maxFeePercent",
  });

const PartialDeploymentConfigSchema = z.object({
  minEthReserve: z.number().optional(),
  vanityAddress: z.boolean().optional(),
  defaultMarketCapEth: z.number().optional(),
  fees: z.discriminatedUnion("type", [StaticFeesOverrideSchema, DynamicFeesOverrideSchema]).optional(),
});

const PartialManagementConfigSchema = z.object({
  claimThresholdEth: z.number().optional(),
  deadTokenVolume24h: z.number().optional(),
  deadTokenWindowHours: z.number().optional(),
});

const PartialOperationsConfigSchema = z.object({
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: z.string().optional(),
  quietHoursEnd: z.string().optional(),
  morningBriefingEnabled: z.boolean().optional(),
  morningBriefingTime: z.string().optional(),
  notificationLevel: z.enum(["action", "warning", "info", "silent"]).optional(),
});

const PartialLlmConfigSchema = z.object({
  screenerModel: z.string().optional(),
  analysisModel: z.string().optional(),
  deployModel: z.string().optional(),
  managerModel: z.string().optional(),
  lessonsModel: z.string().optional(),
  temperature: z.number().min(0).max(1).optional(),
  screenerMaxTokens: z.number().int().positive().optional(),
  analysisMaxTokens: z.number().int().positive().optional(),
  deployMaxTokens: z.number().int().positive().optional(),
  managerMaxTokens: z.number().int().positive().optional(),
  lessonsMaxTokens: z.number().int().positive().optional(),
});

const PartialWalletOverridesSchema = z.object({
  signerPrivateKey: z.string().optional(),
  tokenAdmin: z.string().optional(),
  feeRecipient: z.string().optional(),
});

export const RuntimeOverridesSchema = z.object({
  deployment: PartialDeploymentConfigSchema.optional(),
  management: PartialManagementConfigSchema.optional(),
  operations: PartialOperationsConfigSchema.optional(),
  llm: PartialLlmConfigSchema.optional(),
  walletOverrides: PartialWalletOverridesSchema.optional(),
});

export type RuntimeOverrides = z.infer<typeof RuntimeOverridesSchema>;

const OVERRIDEABLE_TOP_LEVEL_KEYS = new Set<keyof RuntimeOverrides>([
  "deployment",
  "management",
  "operations",
  "llm",
  "walletOverrides",
]);

export function assertRuntimeOverrideKey(key: string): void {
  const [topLevel] = key.split(".");
  if (!topLevel || !OVERRIDEABLE_TOP_LEVEL_KEYS.has(topLevel as keyof RuntimeOverrides)) {
    throw new Error(`Config key "${key}" is locked and must be changed through repo-managed policy files.`);
  }
}

export async function loadRuntimeOverrides(rootDir = process.cwd()): Promise<RuntimeOverrides> {
  assertSafePath(rootDir);
  try {
    const raw = await readFile(join(rootDir, "user-config.json"), "utf-8");
    return RuntimeOverridesSchema.parse(JSON.parse(raw) as unknown);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

export function loadRuntimeOverridesSync(rootDir = process.cwd()): RuntimeOverrides {
  assertSafePath(rootDir);
  const filePath = join(rootDir, "user-config.json");
  if (!existsSync(filePath)) return {};
  const raw = readFileSync(filePath, "utf-8");
  return RuntimeOverridesSchema.parse(JSON.parse(raw) as unknown);
}

export async function saveRuntimeOverrideSection(
  section: keyof RuntimeOverrides,
  data: Record<string, unknown>,
  rootDir = process.cwd(),
): Promise<void> {
  assertSafePath(rootDir);
  if (!OVERRIDEABLE_TOP_LEVEL_KEYS.has(section)) {
    throw new Error(`Config section "${String(section)}" is locked and cannot be stored as a runtime override.`);
  }

  const current = await loadRuntimeOverrides(rootDir);
  const next = {
    ...current,
    [section]: data,
  };

  const validated = RuntimeOverridesSchema.parse(next);
  await writeFile(join(rootDir, "user-config.json"), JSON.stringify(validated, null, 2));
}
