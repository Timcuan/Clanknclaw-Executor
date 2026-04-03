import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadBaseThresholdsPolicy } from "./base-thresholds.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "clank-base-thresholds-"));
  tempDirs.push(dir);
  await mkdir(join(dir, "config"), { recursive: true });
  return dir;
}

describe("loadBaseThresholdsPolicy", () => {
  it("loads repo-managed base thresholds from config/base-thresholds.json", async () => {
    const rootDir = await makeTempRoot();
    await writeFile(
      join(rootDir, "config", "base-thresholds.json"),
      JSON.stringify({
        minVolume1h: 11111,
        minHolderCount: 12,
        minTwitterEngagement: 345,
        chains: ["solana"],
      }),
    );

    const policy = await loadBaseThresholdsPolicy(rootDir);
    expect(policy.minVolume1h).toBe(11111);
    expect(policy.minHolderCount).toBe(12);
    expect(policy.minTwitterEngagement).toBe(345);
    expect(policy.chains).toEqual(["solana"]);
  });
});
