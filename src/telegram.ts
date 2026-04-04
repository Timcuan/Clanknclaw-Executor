import { Markup, Telegraf } from "telegraf";
import { getConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { resolveTokenMetadata } from "./metadata-resolver.js";
import {
  type NotificationLevel,
  type NotificationThreshold,
  shouldSendNotification,
} from "./notification-policy.js";
import { loadRuntimeHealthSnapshot, persistRuntimeHealthSnapshot } from "./runtime-health.js";
import { normalizeTelegramRuntimeError, patchTelegrafRuntime } from "./telegraf-runtime.js";
import {
  renderActiveTokensCard,
  renderAiResultCard,
  renderAllTokensCard,
  renderBaseFlowCard,
  renderCard,
  renderClaimSummaryCard,
  renderCopycatCandidatesCard,
  renderErrorCard,
  renderKeyValue,
  renderList,
  renderMetricRows,
  renderRuntimeHealthCard,
  renderScreenerResultCard,
  renderSourceAlertCard,
  renderSourceHealthCard,
  renderStatusBadge,
} from "./telegram-format.js";
import type { TrendingToken } from "./types.js";

const log = createLogger("telegram");

let _bot: Telegraf | null = null;
const throttledMessageState = new Map<string, number>();
const TELEGRAM_LAUNCH_RETRY_MS = 30_000;
let telegramPollingState: "idle" | "starting" | "started" = "idle";
let telegramRetryTimer: ReturnType<typeof setTimeout> | null = null;
let telegramStopping = false;

const TELEGRAM_TRANSIENT_ERROR_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ECONNREFUSED",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getErrorCause(error: unknown): unknown {
  if (!isRecord(error)) return null;
  return error["cause"];
}

function getErrorCode(error: unknown): string | null {
  if (!isRecord(error)) return null;
  const code = error["code"];
  return typeof code === "string" ? code : null;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isTransientTelegramError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    const code = getErrorCode(current);
    if (code && TELEGRAM_TRANSIENT_ERROR_CODES.has(code)) {
      return true;
    }
    current = getErrorCause(current);
  }

  const message = getErrorMessage(error).toLowerCase();
  return (
    message.includes("fetch failed") ||
    message.includes("socket hang up") ||
    message.includes("retrying the request is safe") ||
    message.includes("request to https://api.telegram.org")
  );
}

export function getTelegrafBot(): Telegraf {
  if (!_bot) {
    const token = process.env["TELEGRAM_BOT_TOKEN"];
    if (!token) throw new Error("TELEGRAM_BOT_TOKEN not set");
    _bot = new Telegraf(token);
    registerBotCommands(_bot);
  }
  return _bot;
}

export async function sendMessage(text: string, extra?: object): Promise<unknown | null> {
  const chatId = process.env["TELEGRAM_CHAT_ID"];
  if (!process.env["TELEGRAM_BOT_TOKEN"] || !chatId) {
    log.debug("Telegram not configured — skipping message");
    return null;
  }
  try {
    const bot = getTelegrafBot();
    return await bot.telegram.sendMessage(chatId, text, {
      parse_mode: "HTML",
      ...extra,
    });
  } catch (err) {
    if (isTransientTelegramError(err)) {
      log.warn({ err }, "Telegram sendMessage transient failure");
    } else {
      log.error({ err }, "Telegram sendMessage failed");
    }
    return null;
  }
}

async function getNotificationThreshold(): Promise<NotificationThreshold> {
  const config = await getConfig();
  return config.operations.notificationLevel;
}

export async function sendAutonomousMessage(
  text: string,
  level: NotificationLevel,
  extra?: object,
): Promise<unknown | null> {
  const threshold = await getNotificationThreshold();
  if (!shouldSendNotification(level, threshold)) {
    log.debug(
      { level, threshold },
      "Telegram autonomous message suppressed by notification policy",
    );
    return null;
  }
  return sendMessage(text, extra);
}

export async function sendThrottledMessage(
  key: string,
  text: string,
  cooldownMs: number,
  level: NotificationLevel = "info",
  extra?: object,
): Promise<unknown | null> {
  const now = Date.now();
  const blockedUntil = throttledMessageState.get(key) ?? 0;
  if (blockedUntil > now) {
    log.debug({ key, blockedUntil }, "Telegram throttled message skipped");
    return null;
  }
  throttledMessageState.set(key, now + cooldownMs);
  return sendAutonomousMessage(text, level, extra);
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function timeAgo(ms: number): string {
  const diff = Date.now() - ms;
  const m = Math.floor(diff / 60_000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d`;
  if (h > 0) return `${h}h`;
  if (m > 0) return `${m}m`;
  return "just now";
}

function chainIcon(chain: string): string {
  if (chain === "solana") return "◎";
  if (chain === "bsc") return "🟡";
  if (chain === "base") return "🔵";
  return "⛓";
}

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatTimestamp(timestamp: number | null): string {
  if (timestamp === null) return "n/a";
  return new Date(timestamp).toLocaleString("en-GB", { hour12: false });
}

// ─── Notification Functions ───────────────────────────────────────────────────

interface DeployNotifParams {
  name: string;
  symbol: string;
  address: string;
  txHash: string;
  trackedWallet: string;
  sourceChain: string;
  signal: string;
  description?: string;
  imageUrl?: string;
}

export async function sendDeployNotification(params: DeployNotifParams): Promise<void> {
  const { name, symbol, address, txHash, sourceChain, signal } = params;
  const src = chainIcon(sourceChain);

  const text = [
    renderCard(`🚀 DEPLOYED · $${symbol}`, [
      `<b>${name}</b>`,
      params.description ? `<i>${params.description}</i>` : `<i>Autonomous Clanker Frontrun</i>`,
      "",
      renderKeyValue("Route", `${src} ${sourceChain.toUpperCase()} → 🔵 BASE`),
      renderKeyValue("Signal", `<code>${signal}</code>`),
      renderKeyValue("Contract", `<code>${address}</code>`),
      renderKeyValue("Tx", `<code>${shortAddr(txHash)}</code>`),
    ]),
  ].join("");

  const buttons = [
    [
      Markup.button.url("🌐 Clanker", `https://www.clanker.world/clanker/${address}`),
      Markup.button.url("📊 GMGN", `https://gmgn.ai/base/token/${address}`),
    ],
    ...(params.imageUrl ? [[Markup.button.url("🖼️ View Image", params.imageUrl)]] : []),
    [
      Markup.button.url("🔍 Basescan", `https://basescan.org/token/${address}`),
      Markup.button.callback("💰 Claim Fees", `claim_${address}`),
    ],
  ];

  await sendAutonomousMessage(text, "action", Markup.inlineKeyboard(buttons));
}

export async function sendFeesClaimedNotification(
  symbol: string,
  address: string,
  amountEth: string,
  txHash: string,
): Promise<void> {
  const text = [
    renderCard(`💰 CLAIMED · ${amountEth} ETH`, [
      renderKeyValue("Token", `<b>$${symbol}</b>`),
      renderKeyValue("Contract", `<code>${address}</code>`),
      renderKeyValue("Tx", `<code>${txHash}</code>`),
    ]),
  ].join("");
  await sendAutonomousMessage(text, "action");
}

export async function sendTokenDeadNotification(symbol: string, address: string): Promise<void> {
  await sendAutonomousMessage(
    renderCard(`💀 DEAD · $${symbol}`, [
      "No meaningful volume for 48h",
      renderKeyValue("Contract", `<code>${address}</code>`),
    ]),
    "action",
  );
}

export async function sendErrorNotification(agent: string, error: string): Promise<void> {
  await sendAutonomousMessage(renderErrorCard(`ERROR · ${agent}`, error), "warning");
}

export async function sendSourceAlertNotification(source: string, message: string): Promise<void> {
  await sendAutonomousMessage(renderSourceAlertCard(source, message), "warning");
}

export async function sendPreferenceChangeNotification(
  title: string,
  lines: string[],
): Promise<void> {
  await sendAutonomousMessage(renderCard(`⚙️ ${title}`, lines), "action");
}

// ─── Verbose Event Notification Cards ────────────────────────────────────────

export async function notifyScreenerStart(opts: {
  runNumber: number
  sources: string[]
  candidateCount: number
}): Promise<void> {
  const msg = renderCard('🔍 Screener Starting', [
    `Run #${opts.runNumber}`,
    `Sources: ${opts.sources.join(', ')}`,
    `Candidates queued: ${opts.candidateCount}`,
  ])
  await sendMessage(msg)
}

export async function notifyScreenerCandidates(opts: {
  candidates: Array<{ symbol: string; verdict: string; signalScore?: number; sourceChain: string }>
  deployCount: number
}): Promise<void> {
  const lines = opts.candidates.slice(0, 5).map(
    c => `• ${c.symbol} (${c.sourceChain}) — ${c.verdict}${c.signalScore ? ` [${c.signalScore}]` : ''}`
  )
  const msg = renderCard('📊 Screener Candidates', [
    ...lines,
    `→ Deploying: ${opts.deployCount}`,
  ])
  await sendMessage(msg)
}

export async function notifyDeployAttempt(opts: {
  symbol: string
  name: string
  sourceChain: string
  targetMarketCap: number
}): Promise<void> {
  const msg = renderCard('🚀 Deploy Attempt', [
    `Token: ${opts.name} ($${opts.symbol})`,
    `Source: ${opts.sourceChain}`,
    `Target mcap: $${opts.targetMarketCap.toLocaleString()}`,
  ])
  await sendMessage(msg)
}

export async function notifyDeployResult(opts: {
  success: boolean
  symbol: string
  address?: string
  txHash?: string
  error?: string
}): Promise<void> {
  const icon = opts.success ? '✅' : '❌'
  const title = `${icon} Deploy ${opts.success ? 'Success' : 'Failed'}: $${opts.symbol}`
  const lines: string[] = []
  if (opts.address) lines.push(`Address: ${opts.address}`)
  if (opts.txHash) lines.push(`Tx: ${opts.txHash.slice(0, 20)}...`)
  if (opts.error) lines.push(`Error: ${opts.error.slice(0, 150)}`)
  const msg = renderCard(title, lines)
  await sendMessage(msg)
}

export async function notifyFeeClaim(opts: {
  symbol: string
  address: string
  feesClaimedETH: number
  totalFeesETH: number
}): Promise<void> {
  const msg = renderCard('💰 Fee Claim', [
    `Token: $${opts.symbol}`,
    `Claimed: ${opts.feesClaimedETH.toFixed(6)} ETH`,
    `Total lifetime: ${opts.totalFeesETH.toFixed(6)} ETH`,
    `Address: ${opts.address.slice(0, 12)}...`,
  ])
  await sendMessage(msg)
}

export async function notifyManagerSummary(opts: {
  cycleNumber: number
  activeTokens: number
  deadTokens: number
  totalFeesETH: number
  claimedThisCycle: number
}): Promise<void> {
  const msg = renderCard('📋 Manager Summary', [
    `Cycle #${opts.cycleNumber}`,
    `Active: ${opts.activeTokens} | Dead: ${opts.deadTokens}`,
    `Claimed this cycle: ${opts.claimedThisCycle.toFixed(6)} ETH`,
    `Total fees ever: ${opts.totalFeesETH.toFixed(6)} ETH`,
  ])
  await sendMessage(msg)
}

function truncateTelegram(text: string, max = 3200): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

// ─── Authorization ───────────────────────────────────────────────────────────

function isAuthorized(chatId: number | undefined): boolean {
  const configured = process.env["TELEGRAM_CHAT_ID"];
  if (!configured) return false;
  return String(chatId) === configured;
}

function isValidAddress(addr: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(addr);
}

function formatLoopSummary(intervalMs: number, enabled: boolean): string {
  const minutes = Math.round(intervalMs / 60_000);
  return `${enabled ? "🟢" : "⏸"} ${minutes}m`;
}

// ─── Bot Commands ─────────────────────────────────────────────────────────────

function registerBotCommands(bot: Telegraf): void {
  const PROPOSAL_TTL_MS = 15 * 60_000;
  interface PendingProposal {
    token: TrendingToken;
    createdAt: number;
  }

  const MENU_TEXT =
    `🤖 <b>Executor</b> — Autonomous Clanker Deployer\n\n` +
    `<b>Monitor:</b>\n` +
    `/status — Balance &amp; agent info\n` +
    `/tokens — Active deployed tokens\n` +
    `/alltokens — All tokens (active + dead)\n` +
    `/earnings — Fee earnings summary\n\n` +
    `<b>Actions:</b>\n` +
    `/screen — Run screener cycle now\n` +
    `/claim — Claim all pending LP fees\n` +
    `/wallets — Tracked wallet pool\n\n` +
    `/sources — Upstream source health\n\n` +
    `/baseflow — Base-native opportunity board\n\n` +
    `/candidates — Copycat-ready candidate board\n\n` +
    `<b>Agent Control:</b>\n` +
    `/agents — Scheduler state\n` +
    `/pauseagent screener|manager|all\n` +
    `/resumeagent screener|manager|all\n` +
    `/stopagent screener|manager|all\n` +
    `/runagent screener|manager|all\n` +
    `/scheduleagent start|stop screener|manager|all HH:MM\n\n` +
    `/setinterval screener|manager|all MINUTES\n\n` +
    `<b>Wallet Config:</b>\n` +
    `/config — View current wallet settings\n` +
    `/deployprefs — View full deploy preferences\n` +
    `/setdeployerpk 0x... — Set custom deployer private key\n` +
    `/resetdeployerpk — Reset deployer private key to env\n` +
    `/setadmin 0x... — Set token admin address\n` +
    `/setrecipient 0x... — Set fee recipient address\n` +
    `/setfees static CLANKER% PAIRED% | dynamic MIN% MAX%\n` +
    `/quiethours off | HH:MM HH:MM — Set quiet hours\n` +
    `/briefing off | HH:MM — Set morning briefing\n` +
    `/resetwallet — Reset to OUR_WALLET\n\n` +
    `💬 Or just chat — AI will answer questions about deployed tokens, performance, etc.`;

  bot.command("start", async (ctx) => {
    await ctx.reply(MENU_TEXT, { parse_mode: "HTML" });
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(MENU_TEXT, { parse_mode: "HTML" });
  });

  bot.command("status", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { state } = await import("./state.js");
    const { getSignerWallet, getWalletBalanceSummary } = await import("./wallet.js");
    const { getAgentControlStatus } = await import("./agent-control.js");
    const [all, balance] = await Promise.all([
      state.listTokens(),
      getWalletBalanceSummary(getSignerWallet()),
    ]);
    const control = getAgentControlStatus();

    const active = all.filter((t) => t.status === "active").length;
    const dead = all.filter((t) => t.status === "dead").length;
    const pending = all.filter((t) => t.status === "pending").length;
    const totalFees = all.reduce((sum, t) => sum + t.totalFeesClaimedETH, 0);
    const lastDeploy = [...all].sort((a, b) => b.deployedAt - a.deployedAt)[0];
    const lastDeployStr = lastDeploy ? timeAgo(lastDeploy.deployedAt) + " ago" : "never";

    const balNum = Number(balance.balanceETH);
    const balIcon = balNum < 0.001 ? "🔴" : balNum < 0.01 ? "🟡" : "🟢";
    const balanceLabel =
      balance.balanceUSD === null
        ? `${balNum.toFixed(6)} ETH`
        : `${balNum.toFixed(6)} ETH ($${balance.balanceUSD.toLocaleString()})`;

    await ctx.reply(
      renderCard("📊 EXECUTOR STATUS", [
        renderMetricRows([
          [`${balIcon} Balance`, balanceLabel],
          ["Signer", `<code>${balance.address}</code>`],
          ["Tokens", `🟢 ${active}  💀 ${dead}  ⏳ ${pending}`],
          ["Total fees", `${totalFees.toFixed(6)} ETH`],
          ["Last deploy", lastDeployStr],
          [
            "Loops",
            `SCREENER ${formatLoopSummary(control.agents.screener.intervalMs, control.agents.screener.enabled)} · MANAGER ${formatLoopSummary(control.agents.manager.intervalMs, control.agents.manager.enabled)}`,
          ],
        ]),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("health", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { loadPersistedAgentControlStatus } = await import("./agent-control.js");
    const { getSourceHealth } = await import("./source-health.js");
    const runtimeHealth = await loadRuntimeHealthSnapshot();
    const control = await loadPersistedAgentControlStatus();

    const sourceSnapshot = runtimeHealth.sources || getSourceHealth();

    await ctx.reply(
      renderRuntimeHealthCard({
        runtimeHealth,
        screenerEnabled: control.agents.screener.enabled,
        managerEnabled: control.agents.manager.enabled,
        sourceSnapshot,
      }),
      { parse_mode: "HTML" },
    );
  });

  bot.command("tokens", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { state } = await import("./state.js");
    const tokens = await state.listTokens("active");
    if (tokens.length === 0) {
      await ctx.reply("No active tokens yet.");
      return;
    }
    await ctx.reply(renderActiveTokensCard(tokens), {
      parse_mode: "HTML",
    });
  });

  bot.command("alltokens", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { state } = await import("./state.js");
    const tokens = await state.listTokens();
    if (tokens.length === 0) {
      await ctx.reply("No tokens deployed yet.");
      return;
    }
    await ctx.reply(renderAllTokensCard(tokens), { parse_mode: "HTML" });
  });

  bot.command("earnings", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { state } = await import("./state.js");
    const tokens = await state.listTokens();
    const total = tokens.reduce((sum, t) => sum + t.totalFeesClaimedETH, 0);
    const active = tokens.filter((t) => t.status === "active").length;
    const topEarners = [...tokens]
      .sort((a, b) => b.totalFeesClaimedETH - a.totalFeesClaimedETH)
      .slice(0, 5)
      .filter((t) => t.totalFeesClaimedETH > 0);

    await ctx.reply(
      renderCard("💰 EARNINGS SUMMARY", [
        renderMetricRows([
          ["Total claimed", `${total.toFixed(6)} ETH`],
          ["Active tokens", `${active}`],
          ["Total deployed", `${tokens.length}`],
        ]),
        ...(topEarners.length > 0
          ? [
              "",
              "<b>Top Earners</b>",
              renderList(
                topEarners.map((t) => `$${t.symbol}: ${t.totalFeesClaimedETH.toFixed(5)} ETH`),
              ),
            ]
          : []),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("screen", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    await ctx.reply(renderCard("⚡ Screener", ["Running screener cycle now..."]), {
      parse_mode: "HTML",
    });
    try {
      const { runScreenerCycle } = await import("./agents/screener.js");
      const result = await runScreenerCycle();
      await ctx.reply(renderScreenerResultCard(result), { parse_mode: "HTML" });
    } catch (err) {
      await ctx.reply(
        renderCard("❌ Screener Failed", [`<code>${String(err).slice(0, 500)}</code>`]),
        { parse_mode: "HTML" },
      );
    }
  });

  bot.command("claim", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    await ctx.reply(
      renderCard("💰 Claim Fees", ["Checking all active tokens for claimable rewards..."]),
      { parse_mode: "HTML" },
    );
    try {
      const { state } = await import("./state.js");
      const { claimTokenRewards } = await import("./tools/deployer.js");
      const tokens = await state.listTokens("active");
      if (tokens.length === 0) {
        await ctx.reply("No active tokens to claim from.");
        return;
      }
      const claimed: Array<{ symbol: string; txHash: string }> = [];
      const failed: string[] = [];
      for (const token of tokens) {
        try {
          const txHash = await claimTokenRewards(token.address as `0x${string}`);
          if (txHash) {
            claimed.push({ symbol: token.symbol, txHash });
          }
        } catch {
          failed.push(token.symbol);
        }
      }
      await ctx.reply(
        renderClaimSummaryCard({
          totalActive: tokens.length,
          claimed,
          failed,
        }),
        { parse_mode: "HTML" },
      );
    } catch (err) {
      await ctx.reply(
        renderCard("❌ Claim Failed", [`<code>${String(err).slice(0, 500)}</code>`]),
        { parse_mode: "HTML" },
      );
    }
  });

  bot.command("wallets", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { trackedWallets } = await import("./tracked-wallets.js");
    const wallets = await trackedWallets.listAll();
    if (wallets.length === 0) {
      await ctx.reply("No tracked wallets.");
      return;
    }
    const items = wallets.slice(0, 10).map((w, i) => {
      const used = w.lastUsed > 0 ? timeAgo(w.lastUsed) + " ago" : "never";
      return `${i + 1}. <code>${shortAddr(w.address)}</code> <i>${w.category}</i> · last used ${used}`;
    });
    await ctx.reply(renderCard(`👛 Tracked Wallets (${wallets.length})`, [renderList(items)]), {
      parse_mode: "HTML",
    });
  });

  bot.command("sources", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { getSourceHealth } = await import("./source-health.js");
    await ctx.reply(renderSourceHealthCard(getSourceHealth()), { parse_mode: "HTML" });
  });

  bot.command("baseflow", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { executeTool } = await import("./tools/executor.js");
    const result = await executeTool("get_base_flow", {});
    await ctx.reply(renderBaseFlowCard(result as Parameters<typeof renderBaseFlowCard>[0]), {
      parse_mode: "HTML",
    });
  });

  bot.command("candidates", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { executeTool } = await import("./tools/executor.js");
    const result = await executeTool("get_copycat_candidates", {});
    await ctx.reply(renderCopycatCandidatesCard(Array.isArray(result) ? result : []), {
      parse_mode: "HTML",
    });
  });

  bot.command("agents", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { getAgentControlAction } = await import("./control/actions/admin.js");
    const status = getAgentControlAction();
    const screener = status.agents.screener;
    const manager = status.agents.manager;
    const formatAgent = (name: string, agent: typeof screener) =>
      `${name}: <b>${renderStatusBadge(agent.enabled)}</b>\n` +
      `next: <code>${formatTimestamp(agent.nextRunAt)}</code>\n` +
      `last: <code>${formatTimestamp(agent.lastRunAt)}</code>\n` +
      `scheduled: <code>${agent.scheduledAction ? `${agent.scheduledAction.action} @ ${formatTimestamp(agent.scheduledAction.at)}` : "none"}</code>`;

    await ctx.reply(
      renderCard("🧭 Agent Control", [
        formatAgent("SCREENER", screener),
        "",
        formatAgent("MANAGER", manager),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("pauseagent", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const target = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!target || !["screener", "manager", "all"].includes(target)) {
      await ctx.reply("❌ Usage: /pauseagent screener|manager|all");
      return;
    }
    const { setAgentControlAction } = await import("./control/actions/admin.js");
    await setAgentControlAction({ target: target as "screener" | "manager" | "all", action: "pause" });
    await ctx.reply(
      renderCard("⏸ AGENT PAUSED", [
        renderKeyValue("Action", "pause"),
        renderKeyValue("Target", `${target}`),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("resumeagent", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const target = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!target || !["screener", "manager", "all"].includes(target)) {
      await ctx.reply("❌ Usage: /resumeagent screener|manager|all");
      return;
    }
    const { setAgentControlAction } = await import("./control/actions/admin.js");
    await setAgentControlAction({ target: target as "screener" | "manager" | "all", action: "resume" });
    await ctx.reply(
      renderCard("▶️ AGENT RESUMED", [
        renderKeyValue("Action", "resume"),
        renderKeyValue("Target", `${target}`),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("stopagent", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const target = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!target || !["screener", "manager", "all"].includes(target)) {
      await ctx.reply("❌ Usage: /stopagent screener|manager|all");
      return;
    }
    const { setAgentControlAction } = await import("./control/actions/admin.js");
    await setAgentControlAction({ target: target as "screener" | "manager" | "all", action: "stop" });
    await ctx.reply(
      renderCard("⏹ AGENT STOPPED", [
        renderKeyValue("Action", "stop"),
        renderKeyValue("Target", `${target}`),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("runagent", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const target = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!target || !["screener", "manager", "all"].includes(target)) {
      await ctx.reply("❌ Usage: /runagent screener|manager|all");
      return;
    }
    const { setAgentControlAction } = await import("./control/actions/admin.js");
    await setAgentControlAction({ target: target as "screener" | "manager" | "all", action: "run_now" });
    await ctx.reply(
      renderCard("⚡ AGENT DISPATCHED", [
        renderKeyValue("Action", "run_now"),
        renderKeyValue("Target", `${target}`),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("scheduleagent", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const parts = ctx.message.text.split(/\s+/);
    const verb = (parts[1] ?? "").trim();
    const target = (parts[2] ?? "").trim();
    const at = (parts[3] ?? "").trim();
    if (
      !["start", "stop"].includes(verb) ||
      !["screener", "manager", "all"].includes(target) ||
      !at
    ) {
      await ctx.reply("❌ Usage: /scheduleagent start|stop screener|manager|all HH:MM");
      return;
    }
    const { setAgentControlAction } = await import("./control/actions/admin.js");
    const result = await setAgentControlAction({
      target: target as "screener" | "manager" | "all",
      action: verb === "start" ? "schedule_start" : "schedule_stop",
      at,
    });
    await ctx.reply(
      renderCard("🗓 AGENT SCHEDULE UPDATED", [
        renderKeyValue("Action", `${verb}`),
        renderKeyValue("Target", `${target}`),
        renderKeyValue("Requested at", `<code>${at}</code>`),
        renderKeyValue("Scheduled for", `<code>${String(result["scheduledFor"] ?? "")}</code>`),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("setinterval", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const parts = ctx.message.text.split(/\s+/);
    const target = (parts[1] ?? "").trim();
    const intervalMinutes = Number(parts[2] ?? "");
    if (
      !["screener", "manager", "all"].includes(target) ||
      !Number.isFinite(intervalMinutes) ||
      intervalMinutes <= 0
    ) {
      await ctx.reply("❌ Usage: /setinterval screener|manager|all MINUTES");
      return;
    }
    const { setAgentControlAction } = await import("./control/actions/admin.js");
    await setAgentControlAction({
      target: target as "screener" | "manager" | "all",
      action: "set_interval",
      intervalMinutes,
    });
    await ctx.reply(
      renderCard("⏱ INTERVAL UPDATED", [
        renderKeyValue("Target", `${target}`),
        renderKeyValue("Interval", `${intervalMinutes} minute(s)`),
      ]),
      { parse_mode: "HTML" },
    );
  });

  // ─── Wallet Config Commands ─────────────────────────────────────────────────

  bot.command("config", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { getWalletConfigAction } = await import("./control/actions/admin.js");
    const wallet = await getWalletConfigAction();

    const signerDisplay = wallet.signerPrivateKeyConfigured
      ? `<code>${wallet.signerWallet}</code> <i>(custom private key override active)</i>`
      : `<code>${wallet.signerWallet}</code> <i>(derived from PRIVATE_KEY env)</i>`;
    const adminDisplay = wallet.overrides.tokenAdmin
      ? `<code>${wallet.tokenAdmin}</code> <i>(custom)</i>`
      : `<code>${wallet.canonicalWallet}</code> <i>(default: OUR_WALLET)</i>`;
    const recipientDisplay = wallet.overrides.feeRecipient
      ? `<code>${wallet.feeRecipient}</code> <i>(custom)</i>`
      : `<code>${wallet.canonicalWallet}</code> <i>(default: OUR_WALLET)</i>`;

    await ctx.reply(
      renderCard("⚙️ Wallet Config", [
        "<b>Deploy wallet</b>",
        signerDisplay,
        "",
        "<b>Canonical OUR_WALLET</b>",
        `<code>${wallet.canonicalWallet}</code>`,
        "",
        "<b>Token Admin</b>",
        adminDisplay,
        "",
        "<b>Fee Recipient</b>",
        recipientDisplay,
        "",
        "<b>Commands</b>",
        renderList([
          "/setdeployerpk 0x... — change signer private key",
          "/resetdeployerpk — reset signer to env",
          "/setadmin 0x... — change token admin",
          "/setrecipient 0x... — change fee recipient",
          "/resetwallet — reset both to OUR_WALLET",
        ]),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("deployprefs", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { getDeployPreferencesAction } = await import("./control/actions/admin.js");
    const prefs = await getDeployPreferencesAction();
    await ctx.reply(
      renderCard("🧩 Deploy Preferences", [
        renderMetricRows([
          ["Signer", `<code>${prefs.signerWallet}</code>`],
          ["OUR_WALLET", `<code>${prefs.canonicalWallet}</code>`],
          ["Custom signer key", `${prefs.signerPrivateKeyConfigured ? "yes" : "no"}`],
          ["Token admin", `<code>${prefs.tokenAdmin}</code>`],
          [
            "Fee recipient",
            `<code>${prefs.feeRecipient}</code>`,
          ],
          [
            "Fee config",
            `${
              prefs.deployment.fees.type === "static"
                ? `static ${prefs.deployment.fees.clankerFeePercent}% / ${prefs.deployment.fees.pairedFeePercent}%`
                : `dynamic ${prefs.deployment.fees.minFeePercent}-${prefs.deployment.fees.maxFeePercent}%`
            }`,
          ],
          [
            "Quiet hours",
            `${prefs.operations.quietHoursEnabled ? `${prefs.operations.quietHoursStart}-${prefs.operations.quietHoursEnd}` : "off"}`,
          ],
          [
            "Morning briefing",
            `${prefs.operations.morningBriefingEnabled ? prefs.operations.morningBriefingTime : "off"}`,
          ],
        ]),
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("setdeployerpk", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const pk = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
      await ctx.reply("❌ Usage: /setdeployerpk 0x...");
      return;
    }
    const { setWalletConfigAction } = await import("./control/actions/admin.js");
    await setWalletConfigAction({ signerPrivateKey: pk });
    await sendPreferenceChangeNotification("Deployer Updated", [
      "Custom signer private key is now active.",
      "New signer will be used for the next deploy and claim cycle.",
    ]);
    await ctx.reply(
      renderCard("✅ Deployer Updated", ["Custom signer private key is now active."]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("resetdeployerpk", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { resetDeployerPrivateKeyAction } = await import("./control/actions/admin.js");
    await resetDeployerPrivateKeyAction();
    await sendPreferenceChangeNotification("Deployer Reset", [
      "Signer private key override removed.",
      "Executor falls back to env PRIVATE_KEY.",
    ]);
    await ctx.reply(
      renderCard("✅ Deployer Reset", ["Signer falls back to env <code>PRIVATE_KEY</code>."]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("setadmin", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const parts = ctx.message.text.split(" ");
    const addr = parts[1]?.trim();
    if (!addr || !isValidAddress(addr)) {
      await ctx.reply("❌ Invalid address.\nUsage: /setadmin 0x...");
      return;
    }
    const { setWalletConfigAction } = await import("./control/actions/admin.js");
    await setWalletConfigAction({ tokenAdmin: addr });
    await sendPreferenceChangeNotification("Token Admin Updated", [
      `Address: <code>${addr}</code>`,
      "Takes effect on the next deploy.",
    ]);
    await ctx.reply(
      renderCard("✅ TOKEN ADMIN UPDATED", [renderKeyValue("Address", `<code>${addr}</code>`)]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("setrecipient", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const parts = ctx.message.text.split(" ");
    const addr = parts[1]?.trim();
    if (!addr || !isValidAddress(addr)) {
      await ctx.reply("❌ Invalid address.\nUsage: /setrecipient 0x...");
      return;
    }
    const { setWalletConfigAction } = await import("./control/actions/admin.js");
    await setWalletConfigAction({ feeRecipient: addr });
    await sendPreferenceChangeNotification("Fee Recipient Updated", [
      `Address: <code>${addr}</code>`,
      "Takes effect on the next deploy and claim.",
    ]);
    await ctx.reply(
      renderCard("✅ FEE RECIPIENT UPDATED", [renderKeyValue("Address", `<code>${addr}</code>`)]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("resetwallet", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const { resetWalletConfigAction } = await import("./control/actions/admin.js");
    await resetWalletConfigAction();
    await sendPreferenceChangeNotification("Wallet Overrides Reset", [
      "Signer falls back to env PRIVATE_KEY.",
      "tokenAdmin and feeRecipient revert to OUR_WALLET.",
    ]);
    await ctx.reply(
      renderCard("✅ Wallet Overrides Reset", [
        "Signer falls back to env <code>PRIVATE_KEY</code>.",
        "tokenAdmin and feeRecipient revert to <code>OUR_WALLET</code>.",
      ]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("setfees", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const parts = ctx.message.text.split(/\s+/);
    const mode = (parts[1] ?? "").trim().toLowerCase();
    if (mode === "static") {
      const clankerFeePercent = Number(parts[2] ?? "");
      const pairedFeePercent = Number(parts[3] ?? "");
      if (!Number.isFinite(clankerFeePercent) || !Number.isFinite(pairedFeePercent)) {
        await ctx.reply("❌ Usage: /setfees static CLANKER% PAIRED%");
        return;
      }
      const { setStaticFeesAction } = await import("./control/actions/admin.js");
      await setStaticFeesAction(clankerFeePercent, pairedFeePercent);
      await sendPreferenceChangeNotification("FEE SETTINGS UPDATED", [
        `Mode: static`,
        `Clanker fee: ${clankerFeePercent}%`,
        `Paired fee: ${pairedFeePercent}%`,
      ]);
      await ctx.reply(
        renderCard("✅ FEE SETTINGS UPDATED", [
          renderKeyValue("Mode", "static"),
          renderKeyValue("Clanker fee", `${clankerFeePercent}%`),
          renderKeyValue("Paired fee", `${pairedFeePercent}%`),
        ]),
        { parse_mode: "HTML" },
      );
      return;
    }
    if (mode === "dynamic") {
      const minFeePercent = Number(parts[2] ?? "");
      const maxFeePercent = Number(parts[3] ?? "");
      if (!Number.isFinite(minFeePercent) || !Number.isFinite(maxFeePercent)) {
        await ctx.reply("❌ Usage: /setfees dynamic MIN% MAX%");
        return;
      }
      const { setDynamicFeesAction } = await import("./control/actions/admin.js");
      await setDynamicFeesAction(minFeePercent, maxFeePercent);
      await sendPreferenceChangeNotification("FEE SETTINGS UPDATED", [
        `Mode: dynamic`,
        `Range: ${minFeePercent}% - ${maxFeePercent}%`,
      ]);
      await ctx.reply(
        renderCard("✅ FEE SETTINGS UPDATED", [
          renderKeyValue("Mode", "dynamic"),
          renderKeyValue("Range", `${minFeePercent}% - ${maxFeePercent}%`),
        ]),
        { parse_mode: "HTML" },
      );
      return;
    }
    await ctx.reply("❌ Usage: /setfees static CLANKER% PAIRED% | dynamic MIN% MAX%");
  });

  bot.command("quiethours", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const parts = ctx.message.text.split(/\s+/);
    const first = (parts[1] ?? "").trim().toLowerCase();
    if (first === "off") {
      const { setQuietHoursAction } = await import("./control/actions/admin.js");
      await setQuietHoursAction({ enabled: false });
      await sendPreferenceChangeNotification("Quiet Hours Updated", [
        "Quiet hours are now <b>off</b>.",
      ]);
      await ctx.reply(
        renderCard("✅ Quiet Hours Updated", [renderKeyValue("Status", "<b>off</b>")]),
        { parse_mode: "HTML" },
      );
      return;
    }
    const start = (parts[1] ?? "").trim();
    const end = (parts[2] ?? "").trim();
    if (!/^\d{1,2}:\d{2}$/.test(start) || !/^\d{1,2}:\d{2}$/.test(end)) {
      await ctx.reply("❌ Usage: /quiethours off | HH:MM HH:MM");
      return;
    }
    const { setQuietHoursAction } = await import("./control/actions/admin.js");
    await setQuietHoursAction({ enabled: true, start, end });
    await sendPreferenceChangeNotification("Quiet Hours Updated", [
      `Window: <b>${start}-${end}</b>`,
    ]);
    await ctx.reply(
      renderCard("✅ Quiet Hours Updated", [renderKeyValue("Window", `<b>${start}-${end}</b>`)]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("briefing", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const value = (ctx.message.text.split(/\s+/)[1] ?? "").trim().toLowerCase();
    if (value === "off") {
      const { setMorningBriefingAction } = await import("./control/actions/admin.js");
      await setMorningBriefingAction({ enabled: false });
      await sendPreferenceChangeNotification("Morning Briefing Updated", [
        "Morning briefing is now <b>off</b>.",
      ]);
      await ctx.reply(
        renderCard("✅ Morning Briefing Updated", [renderKeyValue("Status", "<b>off</b>")]),
        { parse_mode: "HTML" },
      );
      return;
    }
    if (!/^\d{1,2}:\d{2}$/.test(value)) {
      await ctx.reply("❌ Usage: /briefing off | HH:MM");
      return;
    }
    const { setMorningBriefingAction } = await import("./control/actions/admin.js");
    await setMorningBriefingAction({ enabled: true, time: value });
    await sendPreferenceChangeNotification("Morning Briefing Updated", [`Time: <b>${value}</b>`]);
    await ctx.reply(
      renderCard("✅ Morning Briefing Updated", [renderKeyValue("Time", `<b>${value}</b>`)]),
      { parse_mode: "HTML" },
    );
  });

  bot.command("quietnotif", async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const level = (ctx.message.text.split(/\s+/)[1] ?? "").trim().toLowerCase();
    if (!["action", "warning", "info", "silent"].includes(level)) {
      await ctx.reply("❌ Usage: /quietnotif action|warning|info|silent");
      return;
    }
    const { setNotificationLevelAction } = await import("./control/actions/admin.js");
    await setNotificationLevelAction(level as "action" | "warning" | "info" | "silent");
    await ctx.reply(
      renderCard("🔕 Notification Level Updated", [
        renderKeyValue("Level", `<b>${level}</b>`),
        "Slash replies stay active. This only affects autonomous notifications.",
      ]),
      { parse_mode: "HTML" },
    );
  });

  // ─── AI Chat Handler ────────────────────────────────────────────────────────
  const lastProposalMap = new Map<number, PendingProposal>();

  function isAffirmative(text: string): boolean {
    const normalized = text.toLowerCase().trim().replace(/[.!?]/g, "");
    return ["yes", "y", "ok", "confirm", "do it", "deploy", "gas", "lanjut"].includes(normalized);
  }

  function getFreshProposal(chatId: number): TrendingToken | null {
    const pending = lastProposalMap.get(chatId);
    if (!pending) return null;
    if (Date.now() - pending.createdAt > PROPOSAL_TTL_MS) {
      lastProposalMap.delete(chatId);
      return null;
    }
    return pending.token;
  }

  bot.on("text", async (ctx) => {
    // Skip commands (already handled above)
    if (ctx.message.text.startsWith("/")) return;
    // Only respond to authorized chat
    if (!isAuthorized(ctx.chat?.id)) return;

    const chatId = ctx.chat.id;
    const text = ctx.message.text.trim();
    const isCA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text) || /^0x[0-9a-fA-F]{40}$/.test(text);

    let initialContext: TrendingToken | null = null;
    let hint = "";

    if (isCA) {
      initialContext = await resolveTokenMetadata(text);
      if (initialContext) {
        lastProposalMap.set(chatId, { token: initialContext, createdAt: Date.now() });
      }
    } else if (isAffirmative(text)) {
      const last = getFreshProposal(chatId);
      if (last) {
        initialContext = last;
        lastProposalMap.delete(chatId);
        hint = `\n\n[SYSTEM HINT]: The user confirmed the previous proposal for $${last.symbol}. Proceed with deploy_token now.`;
      }
    } else {
      const pending = lastProposalMap.get(chatId);
      if (pending && Date.now() - pending.createdAt > PROPOSAL_TTL_MS) {
        lastProposalMap.delete(chatId);
      }
    }

    await ctx.reply(initialContext ? "🔍 Analyzing token proposal..." : "🤔 Thinking...");
    try {
      const { runAgent } = await import("./agent.js");
      const result = await runAgent({
        role: "GENERAL",
        userMessage: text + hint,
        initialContext,
      });
      await ctx.reply(renderAiResultCard(truncateTelegram(result || "(no response)", 3600)), {
        parse_mode: "HTML",
      });
    } catch (err) {
      await ctx.reply(renderCard("❌ AI Error", [`<code>${String(err).slice(0, 500)}</code>`]), {
        parse_mode: "HTML",
      });
    }
  });

  // Inline action: claim fees for specific token
  bot.action(/^claim_(.+)$/, async (ctx) => {
    if (!isAuthorized(ctx.chat?.id)) return;
    const address = ctx.match[1];
    if (!address) return;
    await ctx.answerCbQuery("Claiming...");
    try {
      const { claimTokenRewards } = await import("./tools/deployer.js");
      const txHash = await claimTokenRewards(address as `0x${string}`);
      await ctx.reply(txHash ? `✅ Claimed!\n<code>${txHash}</code>` : "⚠️ No fees to claim.", {
        parse_mode: "HTML",
      });
    } catch (err) {
      await ctx.reply(`❌ Claim failed: ${String(err)}`);
    }
  });
}

export async function startTelegramBot(): Promise<void> {
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    log.info("TELEGRAM_BOT_TOKEN not set — bot disabled");
    return;
  }
  await patchTelegrafRuntime();
  const bot = getTelegrafBot();

  const commands = [
    { command: "status", description: "Balance & agent status" },
    { command: "health", description: "Runtime health snapshot" },
    { command: "tokens", description: "Active deployed tokens" },
    { command: "alltokens", description: "All tokens (active + dead)" },
    { command: "earnings", description: "Fee earnings summary" },
    { command: "screen", description: "Run screener cycle now" },
    { command: "claim", description: "Claim all pending LP fees" },
    { command: "wallets", description: "Tracked wallet pool" },
    { command: "sources", description: "Upstream source health" },
    { command: "baseflow", description: "Base-native opportunity board" },
    { command: "candidates", description: "Copycat-ready candidate board" },
    { command: "agents", description: "Agent control status" },
    { command: "pauseagent", description: "Pause screener/manager/all" },
    { command: "resumeagent", description: "Resume screener/manager/all" },
    { command: "stopagent", description: "Stop screener/manager/all" },
    { command: "runagent", description: "Run screener/manager/all now" },
    { command: "scheduleagent", description: "Schedule start/stop for agent loops" },
    { command: "setinterval", description: "Set screener/manager/all interval in minutes" },
    { command: "config", description: "View wallet config (admin, recipient)" },
    { command: "deployprefs", description: "View full deploy preferences" },
    { command: "setdeployerpk", description: "Set deployer private key override" },
    { command: "resetdeployerpk", description: "Reset deployer private key override" },
    { command: "setadmin", description: "Set tokenAdmin address" },
    { command: "setrecipient", description: "Set fee recipient address" },
    { command: "setfees", description: "Set static fee bps" },
    { command: "quiethours", description: "Set quiet hours or disable them" },
    { command: "briefing", description: "Set or disable morning briefing" },
    { command: "quietnotif", description: "Set autonomous notification level" },
    { command: "resetwallet", description: "Reset wallet overrides to OUR_WALLET" },
    { command: "help", description: "Show command menu" },
  ];

  log.info("Starting Telegram bot");
  await persistRuntimeHealthSnapshot({
    telegram: {
      status: "starting",
      lastError: null,
      lastStartedAt: null,
    },
  });

  void bot.telegram
    .setMyCommands(commands)
    .then(() => {
      log.info("Telegram commands registered");
    })
    .catch((err: unknown) => {
      if (isTransientTelegramError(err)) {
        log.warn({ err }, "Telegram setMyCommands transient failure");
      } else {
        log.error({ err }, "Telegram setMyCommands failed");
      }
    });

  const scheduleRetry = (reason: string): void => {
    if (telegramStopping || telegramRetryTimer) {
      return;
    }
    telegramRetryTimer = setTimeout(() => {
      telegramRetryTimer = null;
      void launchTelegramPolling(bot);
    }, TELEGRAM_LAUNCH_RETRY_MS);
    void persistRuntimeHealthSnapshot({
      telegram: {
        status: "retrying",
        lastError: reason,
        lastStartedAt: null,
      },
    });
    log.warn({ retryInMs: TELEGRAM_LAUNCH_RETRY_MS, reason }, "Telegram polling retry scheduled");
  };

  const launchTelegramPolling = async (instance: Telegraf): Promise<void> => {
    if (
      telegramStopping ||
      telegramPollingState === "starting" ||
      telegramPollingState === "started"
    ) {
      return;
    }
    telegramPollingState = "starting";
    try {
      await instance.launch();
      telegramPollingState = "started";
      await persistRuntimeHealthSnapshot({
        telegram: {
          status: "ready",
          lastError: null,
          lastStartedAt: Date.now(),
        },
      });
      log.info("Telegram bot started (polling)");
    } catch (error) {
      telegramPollingState = "idle";
      const normalized = normalizeTelegramRuntimeError(error);
      const transient = isTransientTelegramError(normalized);
      await persistRuntimeHealthSnapshot({
        telegram: {
          status: transient ? "retrying" : "failed",
          lastError: normalized.message,
          lastStartedAt: null,
        },
      });
      if (transient) {
        log.warn({ err: normalized }, "Telegram bot launch transient failure");
        scheduleRetry(normalized.message);
      } else {
        log.error({ err: normalized }, "Telegram bot launch failed");
      }
    }
  };

  void launchTelegramPolling(bot);

  const stopPolling = (signal: "SIGINT" | "SIGTERM"): void => {
    telegramStopping = true;
    if (telegramRetryTimer) {
      clearTimeout(telegramRetryTimer);
      telegramRetryTimer = null;
    }
    if (telegramPollingState !== "started") {
      telegramPollingState = "idle";
      return;
    }
    try {
      bot.stop(signal);
    } catch (err) {
      log.warn({ err, signal }, "Telegram bot stop skipped");
    } finally {
      telegramPollingState = "idle";
    }
  };

  process.once("SIGINT", () => {
    stopPolling("SIGINT");
  });
  process.once("SIGTERM", () => {
    stopPolling("SIGTERM");
  });
}
