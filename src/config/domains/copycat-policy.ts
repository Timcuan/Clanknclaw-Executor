import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const CopycatPolicySchema = z.object({
  exactImageRequired: z.boolean().default(true),
  exactSymbolRequired: z.boolean().default(true),
  exactNameRequired: z.boolean().default(true),
  approvalRequired: z.boolean().default(true),
});

export type CopycatPolicy = z.infer<typeof CopycatPolicySchema>;

const DEFAULT_COPYCAT_POLICY = CopycatPolicySchema.parse({});

export async function loadCopycatPolicy(rootDir = process.cwd()): Promise<CopycatPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/copycat-policy.json",
    CopycatPolicySchema,
    DEFAULT_COPYCAT_POLICY,
  );
}
