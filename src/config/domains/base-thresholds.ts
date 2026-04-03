import { z } from "zod";
import { ScreeningConfigSchema } from "../schema.js";
import { loadJsonConfigFile } from "./file-utils.js";

export const BaseThresholdsPolicySchema = ScreeningConfigSchema;
export type BaseThresholdsPolicy = z.infer<typeof BaseThresholdsPolicySchema>;

const DEFAULT_BASE_THRESHOLDS = BaseThresholdsPolicySchema.parse({});

export async function loadBaseThresholdsPolicy(rootDir = process.cwd()): Promise<BaseThresholdsPolicy> {
  return loadJsonConfigFile(
    rootDir,
    "config/base-thresholds.json",
    BaseThresholdsPolicySchema,
    DEFAULT_BASE_THRESHOLDS,
  );
}
