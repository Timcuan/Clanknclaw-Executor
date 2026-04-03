import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const SystemPolicySchema = z.object({
  enabledLanes: z
    .object({
      base: z.boolean().default(true),
      crosschain: z.boolean().default(true),
      copycat: z.boolean().default(true),
    })
    .default(() => ({
      base: true,
      crosschain: true,
      copycat: true,
    })),
  defaultDeployMode: z.enum(["approval", "auto"]).default("approval"),
});

export type SystemPolicy = z.infer<typeof SystemPolicySchema>;

const DEFAULT_SYSTEM_POLICY = SystemPolicySchema.parse({});

export async function loadSystemPolicy(rootDir = process.cwd()): Promise<SystemPolicy> {
  return loadJsonConfigFile(rootDir, "config/system.json", SystemPolicySchema, DEFAULT_SYSTEM_POLICY);
}
