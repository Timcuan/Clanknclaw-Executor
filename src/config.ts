import fs from "node:fs";
import path from "node:path";
import { loadBaseThresholdsPolicy } from "./config/domains/base-thresholds.js";
import { loadRuntimeOverrides, type RuntimeOverrides } from "./config/runtime-overrides.js";
import { UserConfigSchema, type UserConfig } from "./config/schema.js";
import { loadSecrets } from "./config/secrets.js";

export { UserConfigSchema };

type LoadConfigOptions = {
  rootDir?: string;
};

type RuntimeConfigSection = Exclude<keyof UserConfig, "screening">;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeDeep(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const existing = result[key];
    if (isPlainObject(existing) && isPlainObject(value)) {
      result[key] = mergeDeep(existing, value);
      continue;
    }
    result[key] = value;
  }
  return result;
}

export function validateEnv(env: Record<string, string | undefined>): void {
  loadSecrets(env);
}

export async function loadConfig(
  overrides: Record<string, unknown> = {},
  options: LoadConfigOptions = {},
): Promise<UserConfig> {
  const rootDir = options.rootDir ?? process.cwd();
  const [baseThresholds, runtimeOverrides] = await Promise.all([
    loadBaseThresholdsPolicy(rootDir),
    loadRuntimeOverrides(rootDir),
  ]);

  const merged = mergeDeep(
    {
      screening: baseThresholds,
      ...runtimeOverrides,
    },
    overrides,
  );

  return UserConfigSchema.parse(merged);
}

let _config: UserConfig | null = null;
export async function getConfig(): Promise<UserConfig> {
  if (!_config) _config = await loadConfig();
  return _config;
}

let _saveQueue: Promise<void> = Promise.resolve();

export async function saveConfig(section: RuntimeConfigSection, data: Record<string, unknown>): Promise<void> {
  _saveQueue = _saveQueue.then(async () => {
    _config = null; // invalidate cache before read
    const current = await loadRuntimeOverrides();
    const next: RuntimeOverrides = { ...current, [section]: data };
    const filePath = path.join(process.cwd(), "user-config.json");
    const tmp = `${filePath}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(next, null, 2));
    await fs.promises.rename(tmp, filePath);
    _config = null; // invalidate cache after write
  });
  return _saveQueue;
}
