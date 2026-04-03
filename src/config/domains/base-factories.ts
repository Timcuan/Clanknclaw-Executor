import { z } from "zod";
import { loadJsonConfigFile } from "./file-utils.js";

export const BaseFactoriesPolicySchema = z.object({
  factories: z.array(z.enum(["bankr", "clanker", "zora", "doppler", "virtual"])).default([
    "bankr",
    "clanker",
    "zora",
    "doppler",
    "virtual",
  ]),
});

export type BaseFactoriesPolicy = z.infer<typeof BaseFactoriesPolicySchema>;

const DEFAULT_BASE_FACTORIES = BaseFactoriesPolicySchema.parse({});

export async function loadBaseFactoriesPolicy(rootDir = process.cwd()): Promise<BaseFactoriesPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/base-factories.json",
    BaseFactoriesPolicySchema,
    DEFAULT_BASE_FACTORIES,
  );
}
