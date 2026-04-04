import { z } from "zod";

export const ScreeningConfigSchema = z.object({
  minVolume1h: z.number().default(5000),
  /**
   * Minimum 1-hour swap count for a token to pass screening.
   * This value is injected into the LLM system prompt as a hard gate.
   * Runtime data-source pre-filters (e.g. fetchDexscreenerLatestProfiles) use
   * their own lower thresholds as OR-conditions with minVolume; those are
   * intentionally looser so borderline tokens still reach the LLM for judgment.
   * CrosschainThresholdsPolicySchema.minSwaps1h mirrors this for crosschain lanes.
   */
  minSwaps1h: z.number().default(15),
  minHolderCount: z.number().default(50),
  minTwitterEngagement: z.number().default(200),
  chains: z.array(z.enum(["solana", "bsc"])).default(["solana", "bsc"]),
});

export const StaticFeesSchema = z.object({
  type: z.literal("static").default("static"),
  clankerFeePercent: z.number().min(0).max(100).default(10),
  pairedFeePercent: z.number().min(0).max(100).default(10),
});

export const DynamicFeesSchema = z.object({
  type: z.literal("dynamic").default("dynamic"),
  minFeePercent: z.number().min(1).max(10).default(1),
  maxFeePercent: z.number().min(1).max(10).default(5),
});

export const DeploymentConfigSchema = z.object({
  minEthReserve: z.number().default(0.0001),
  vanityAddress: z.boolean().default(true),
  defaultMarketCapEth: z.number().default(10),
  fees: z.discriminatedUnion("type", [StaticFeesSchema, DynamicFeesSchema]).default(() => ({
    type: "static" as const,
    clankerFeePercent: 10,
    pairedFeePercent: 10,
  })),
});

export const ManagementConfigSchema = z.object({
  claimThresholdEth: z.number().default(0.001),
  deadTokenVolume24h: z.number().default(100),
  deadTokenWindowHours: z.number().default(48),
});


export const WalletOverridesSchema = z.object({
  signerPrivateKey: z.string().optional(),
  tokenAdmin: z.string().optional(),
  feeRecipient: z.string().optional(),
});


export const OperationsConfigSchema = z.object({
  quietHoursEnabled: z.boolean().default(false),
  quietHoursStart: z.string().default("23:00"),
  quietHoursEnd: z.string().default("07:00"),
  morningBriefingEnabled: z.boolean().default(true),
  morningBriefingTime: z.string().default("07:30"),
  notificationLevel: z.enum(["action", "warning", "info", "silent"]).default("warning"),
});

export const LlmConfigSchema = z.object({
  screenerModel: z.string().default("google/gemini-flash-2.0-001"),
  analysisModel: z.string().default("google/gemini-flash-2.0-001"),
  deployModel: z.string().default("google/gemini-flash-2.0-001"),
  managerModel: z.string().default("google/gemini-flash-2.0-001"),
  lessonsModel: z.string().default("google/gemini-flash-2.0-001"),
  temperature: z.number().min(0).max(1).default(0.2),
  screenerMaxTokens: z.number().int().positive().default(1500),
  analysisMaxTokens: z.number().int().positive().default(800),
  deployMaxTokens: z.number().int().positive().default(1500),
  managerMaxTokens: z.number().int().positive().default(800),
  lessonsMaxTokens: z.number().int().positive().default(500),
});

export const UserConfigSchema = z.object({
  screening: ScreeningConfigSchema.default(() => ScreeningConfigSchema.parse({})),
  deployment: DeploymentConfigSchema.default(() => DeploymentConfigSchema.parse({})),
  management: ManagementConfigSchema.default(() => ManagementConfigSchema.parse({})),
  operations: OperationsConfigSchema.default(() => OperationsConfigSchema.parse({})),
  llm: LlmConfigSchema.default(() => LlmConfigSchema.parse({})),
  walletOverrides: WalletOverridesSchema.default(() => WalletOverridesSchema.parse({})),
});

export type UserConfig = z.infer<typeof UserConfigSchema>;
