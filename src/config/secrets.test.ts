import { describe, expect, it, test } from "vitest";
import { loadSecrets } from "./secrets.js";

describe("loadSecrets", () => {
  it("throws when required secrets are missing", () => {
    expect(() => loadSecrets({})).toThrow(/PRIVATE_KEY/);
  });

  it("accepts Telegram as optional", () => {
    const secrets = loadSecrets({
      PRIVATE_KEY: "0x" + "a".repeat(64),
      OUR_WALLET: "0xdef",
      ALCHEMY_RPC: "https://rpc",
      OPENROUTER_API_KEY: "sk-or-test",
      PINATA_JWT: "jwt-test",
    });

    expect(secrets.telegramBotToken).toBeUndefined();
    expect(secrets.telegramChatId).toBeUndefined();
  });

  test("throws without leaking secret values in error message", () => {
    const badEnv = { PRIVATE_KEY: "not-a-valid-key", OPENROUTER_API_KEY: "sk-secret-value" };
    expect(() => loadSecrets(badEnv)).toThrow();
    try {
      loadSecrets(badEnv);
    } catch (e: any) {
      expect(e.message).not.toContain("sk-secret-value");
      expect(e.message).not.toContain("not-a-valid-key");
    }
  });

  test("validates private key format", () => {
    const env = { PRIVATE_KEY: "0xinvalid", OPENROUTER_API_KEY: "key" };
    expect(() => loadSecrets(env)).toThrow(/private key/i);
  });
});
