import { describe, expect, it } from "vitest";
import { loadSecrets } from "./secrets.js";

describe("loadSecrets", () => {
  it("throws when required secrets are missing", () => {
    expect(() => loadSecrets({})).toThrow(/PRIVATE_KEY/);
  });

  it("accepts Telegram as optional", () => {
    const secrets = loadSecrets({
      PRIVATE_KEY: "0xabc",
      OUR_WALLET: "0xdef",
      ALCHEMY_RPC: "https://rpc",
      OPENROUTER_API_KEY: "sk-or-test",
      PINATA_JWT: "jwt-test",
    });

    expect(secrets.telegramBotToken).toBeUndefined();
    expect(secrets.telegramChatId).toBeUndefined();
  });
});
