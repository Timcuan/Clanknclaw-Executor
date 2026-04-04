import { z } from "zod";

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;

const SecretsSchema = z.object({
  PRIVATE_KEY: z
    .string()
    .regex(PRIVATE_KEY_RE, "private key must be 0x followed by 64 hex characters")
    .optional(),
  OUR_WALLET: z.string().optional(),
  ALCHEMY_RPC: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  PINATA_JWT: z.string().optional(),
  QUICKNODE_RPC: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  EXECUTOR_RELAY_ENABLED: z.string().optional(),
  EXECUTOR_RELAY_URL: z.string().optional(),
  EXECUTOR_RELAY_KEY: z.string().optional(),
  EXECUTOR_RELAY_TIMEOUT_MS: z.string().optional(),
});

export type Secrets = {
  privateKey?: string | undefined;
  ourWallet?: string | undefined;
  alchemyRpc?: string | undefined;
  openrouterApiKey?: string | undefined;
  pinataJwt?: string | undefined;
  quicknodeRpc?: string | undefined;
  telegramBotToken?: string | undefined;
  telegramChatId?: string | undefined;
  executorRelayEnabled?: string | undefined;
  executorRelayUrl?: string | undefined;
  executorRelayKey?: string | undefined;
  executorRelayTimeoutMs?: string | undefined;
};

export function loadSecrets(env: Record<string, string | undefined> = process.env): Secrets {
  const result = SecretsSchema.safeParse(env);
  if (!result.success) {
    const message = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid secrets configuration — ${message}`);
  }

  const parsed = result.data;

  // Conditional validation: if no relay is configured, we MUST have local secrets.
  const hasRelay = !!(parsed.EXECUTOR_RELAY_URL && parsed.EXECUTOR_RELAY_URL.length > 0);
  
  if (!hasRelay) {
    const missing = [];
    if (!parsed.PRIVATE_KEY) missing.push("PRIVATE_KEY");
    if (!parsed.OUR_WALLET) missing.push("OUR_WALLET");
    if (!parsed.ALCHEMY_RPC) missing.push("ALCHEMY_RPC");
    if (!parsed.OPENROUTER_API_KEY) missing.push("OPENROUTER_API_KEY");
    if (!parsed.PINATA_JWT) missing.push("PINATA_JWT");

    if (missing.length > 0) {
      throw new Error(
        `Invalid secrets configuration — [No Relay] Missing required fields: ${missing.join(", ")}`,
      );
    }
  }

  const secrets: Secrets = {
    privateKey: parsed.PRIVATE_KEY,
    ourWallet: parsed.OUR_WALLET,
    alchemyRpc: parsed.ALCHEMY_RPC,
    openrouterApiKey: parsed.OPENROUTER_API_KEY,
    pinataJwt: parsed.PINATA_JWT,
  };

  if (parsed.QUICKNODE_RPC) secrets.quicknodeRpc = parsed.QUICKNODE_RPC;
  if (parsed.TELEGRAM_BOT_TOKEN) secrets.telegramBotToken = parsed.TELEGRAM_BOT_TOKEN;
  if (parsed.TELEGRAM_CHAT_ID) secrets.telegramChatId = parsed.TELEGRAM_CHAT_ID;
  if (parsed.EXECUTOR_RELAY_ENABLED) secrets.executorRelayEnabled = parsed.EXECUTOR_RELAY_ENABLED;
  if (parsed.EXECUTOR_RELAY_URL) secrets.executorRelayUrl = parsed.EXECUTOR_RELAY_URL;
  if (parsed.EXECUTOR_RELAY_KEY) secrets.executorRelayKey = parsed.EXECUTOR_RELAY_KEY;
  if (parsed.EXECUTOR_RELAY_TIMEOUT_MS) {
    secrets.executorRelayTimeoutMs = parsed.EXECUTOR_RELAY_TIMEOUT_MS;
  }

  return secrets;
}
