import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig, validateEnv } from "./config.js";
import {
  ScreeningConfigSchema,
  LlmConfigSchema,
} from "./config/schema.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "clank-config-"));
  tempDirs.push(dir);
  await mkdir(join(dir, "config"), { recursive: true });
  return dir;
}

describe("loadConfig", () => {
  it("loads user-config.json with defaults", async () => {
    const config = await loadConfig();
    expect(config.screening.minVolume1h).toBeTypeOf("number");
    expect(config.screening.chains).toContain("solana");
    expect(config.deployment.minEthReserve).toBeGreaterThan(0);
    expect(config.deployment.defaultMarketCapEth).toBe(10);
    expect(config.deployment.fees.type).toBe("static");
    expect(config.operations.morningBriefingEnabled).toBe(true);
    expect(config.llm.deployModel).toBeTruthy();
    expect(config.llm.temperature).toBe(0.2);
    expect(config.llm.screenerMaxTokens).toBeGreaterThan(0);
  });

  it("merges partial overrides with defaults", async () => {
    const config = await loadConfig({ screening: { minVolume1h: 99999 } });
    expect(config.screening.minVolume1h).toBe(99999);
    expect(config.screening.chains).toContain("solana");
  });

  it("loads screening policy from repo-managed config files", async () => {
    const rootDir = await makeTempRoot();
    await writeFile(
      join(rootDir, "config", "base-thresholds.json"),
      JSON.stringify({
        minVolume1h: 54321,
        minHolderCount: 42,
        minTwitterEngagement: 777,
        chains: ["bsc"],
      }),
    );

    const config = await loadConfig({}, { rootDir });
    expect(config.screening.minVolume1h).toBe(54321);
    expect(config.screening.minHolderCount).toBe(42);
    expect(config.screening.minTwitterEngagement).toBe(777);
    expect(config.screening.chains).toEqual(["bsc"]);
  });

  it("keeps locked screening policy from repo config while still applying allowed runtime overrides", async () => {
    const rootDir = await makeTempRoot();
    await writeFile(
      join(rootDir, "config", "base-thresholds.json"),
      JSON.stringify({
        minVolume1h: 12345,
      }),
    );
    await writeFile(
      join(rootDir, "user-config.json"),
      JSON.stringify({
        screening: { minVolume1h: 99999 },
        operations: { notificationLevel: "silent" },
      }),
    );

    const config = await loadConfig({}, { rootDir });
    expect(config.screening.minVolume1h).toBe(12345);
    expect(config.operations.notificationLevel).toBe("silent");
  });
});

describe("ScreeningConfigSchema defaults", () => {
  it("minVolume1h defaults to 5000", () => {
    const c = ScreeningConfigSchema.parse({});
    expect(c.minVolume1h).toBe(5000);
  });

  it("minSwaps1h defaults to 15", () => {
    const c = ScreeningConfigSchema.parse({});
    expect(c.minSwaps1h).toBe(15);
  });

  it("minHolderCount defaults to 50", () => {
    const c = ScreeningConfigSchema.parse({});
    expect(c.minHolderCount).toBe(50);
  });
});

describe("LlmConfigSchema defaults", () => {
  it("screenerModel defaults to gemini-2.0-flash", () => {
    const c = LlmConfigSchema.parse({});
    expect(c.screenerModel).toBe("google/gemini-2.0-flash-001");
  });
});

describe("validateEnv", () => {
  it("throws when required env vars are missing", () => {
    expect(() => validateEnv({})).toThrow(/PRIVATE_KEY/);
  });

  it("passes when all required env vars present", () => {
    const env = {
      PRIVATE_KEY: "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      OUR_WALLET: "0xdef",
      ALCHEMY_RPC: "https://rpc",
      OPENROUTER_API_KEY: "sk-or-test",
      PINATA_JWT: "jwt-test",
      TELEGRAM_BOT_TOKEN: "123:token",
      TELEGRAM_CHAT_ID: "999",
    };
    expect(() => validateEnv(env)).not.toThrow();
  });

  it("passes when Telegram env vars are omitted", () => {
    const env = {
      PRIVATE_KEY: "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      OUR_WALLET: "0xdef",
      ALCHEMY_RPC: "https://rpc",
      OPENROUTER_API_KEY: "sk-or-test",
      PINATA_JWT: "jwt-test",
    };
    expect(() => validateEnv(env)).not.toThrow();
  });
});
