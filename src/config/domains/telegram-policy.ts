import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const TelegramPolicySchema = z.object({
  quietByDefault: z.boolean().default(false),
  allowVerboseRuntimeFeed: z.boolean().default(false),
  approvalPromptsEnabled: z.boolean().default(true),
});

export type TelegramPolicy = z.infer<typeof TelegramPolicySchema>;

const DEFAULT_TELEGRAM_POLICY = TelegramPolicySchema.parse({});

export async function loadTelegramPolicy(rootDir = process.cwd()): Promise<TelegramPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/telegram-policy.json",
    TelegramPolicySchema,
    DEFAULT_TELEGRAM_POLICY,
  );
}
