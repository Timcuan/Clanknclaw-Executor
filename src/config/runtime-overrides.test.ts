import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, test } from "vitest";
import {
  assertRuntimeOverrideKey,
  loadRuntimeOverrides,
  loadRuntimeOverridesSync,
  RuntimeOverridesSchema,
} from "./runtime-overrides.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempRoot(): Promise<string> {
  // Create temp dir within project root to satisfy assertSafePath checks
  const projectRoot = process.cwd();
  const dir = await mkdtemp(join(projectRoot, ".test-runtime-overrides-"));
  tempDirs.push(dir);
  await mkdir(dir, { recursive: true });
  return dir;
}

describe("loadRuntimeOverrides", () => {
  it("loads only runtime-overrideable sections from user-config.json", async () => {
    const rootDir = await makeTempRoot();
    await writeFile(
      join(rootDir, "user-config.json"),
      JSON.stringify({
        screening: { minVolume1h: 99999 },
        operations: { notificationLevel: "silent" },
        walletOverrides: { feeRecipient: "0x123" },
      }),
    );

    const overrides = await loadRuntimeOverrides(rootDir);
    expect(overrides.operations?.notificationLevel).toBe("silent");
    expect(overrides.walletOverrides?.feeRecipient).toBe("0x123");
    expect(overrides).not.toHaveProperty("screening");
  });
});

describe("assertRuntimeOverrideKey", () => {
  it("rejects locked policy keys", () => {
    expect(() => assertRuntimeOverrideKey("screening.minVolume1h")).toThrow(/locked/i);
  });

  it("allows runtime operation keys", () => {
    expect(() => assertRuntimeOverrideKey("operations.notificationLevel")).not.toThrow();
  });
});

describe("runtime-overrides path safety", () => {
  test("rejects rootDir that escapes project root", () => {
    expect(() => loadRuntimeOverridesSync("/../../../etc")).toThrow(/path/i);
  });
});

describe("fee validation", () => {
  test("rejects dynamic fee config where min > max", () => {
    expect(() =>
      RuntimeOverridesSchema.parse({
        deployment: { fees: { type: "dynamic", minFeePercent: 8, maxFeePercent: 3 } },
      })
    ).toThrow();
  });
});
