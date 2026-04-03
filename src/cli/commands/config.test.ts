import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configSetCli } from "./config.js";

const tempDirs: string[] = [];
const originalCwd = process.cwd();

afterEach(async () => {
  process.chdir(originalCwd);
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "clank-config-cli-"));
  tempDirs.push(dir);
  await mkdir(join(dir, "config"), { recursive: true });
  process.chdir(dir);
  return dir;
}

describe("configSetCli", () => {
  it("rejects locked policy keys", async () => {
    await makeTempRoot();
    await expect(configSetCli("screening.minVolume1h", "25000")).rejects.toThrow(/locked/i);
  });

  it("writes allowed runtime override keys to user-config.json", async () => {
    const rootDir = await makeTempRoot();
    await configSetCli("operations.notificationLevel", "silent");

    const raw = await readFile(join(rootDir, "user-config.json"), "utf-8");
    expect(JSON.parse(raw)).toEqual({
      operations: {
        notificationLevel: "silent",
      },
    });
  });
});
