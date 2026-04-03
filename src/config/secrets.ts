import { z } from "zod";

const SecretsSchema = z.object({
  PRIVATE_KEY: z.string().min(1, "PRIVATE_KEY is required"),
  OUR_WALLET: z.string().min(1, "OUR_WALLET is required"),
  ALCHEMY_RPC: z.string().min(1, "ALCHEMY_RPC is required"),
  OPENROUTER_API_KEY: z.string().min(1, "OPENROUTER_API_KEY is required"),
  PINATA_JWT: z.string().min(1, "PINATA_JWT is required"),
  QUICKNODE_RPC: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  EXECUTOR_RELAY_ENABLED: z.string().optional(),
  EXECUTOR_RELAY_URL: z.string().optional(),
  EXECUTOR_RELAY_KEY: z.string().optional(),
  EXECUTOR_RELAY_TIMEOUT_MS: z.string().optional(),
});

export type Secrets = {
  privateKey: string;
  ourWallet: string;
  alchemyRpc: string;
  openrouterApiKey: string;
  pinataJwt: string;
  quicknodeRpc?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  executorRelayEnabled?: string;
  executorRelayUrl?: string;
  executorRelayKey?: string;
  executorRelayTimeoutMs?: string;
};

export function loadSecrets(env: Record<string, string | undefined> = process.env): Secrets {
  const parsed = SecretsSchema.parse(env);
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
