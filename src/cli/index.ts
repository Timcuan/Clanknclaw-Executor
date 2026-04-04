#!/usr/bin/env node
import { Command } from "commander";
import { loadEnvFile } from "../env.js";

loadEnvFile();

const program = new Command();

program
  .name("executor")
  .description("Executor — Clanker Autonomous Token Deployer on Base")
  .version("1.0.0")
  .option("--json", "Output as JSON")
  .option("--verbose", "Verbose logging")
  .option("--quiet", "Suppress non-essential output");

// start / stop
program
  .command("start")
  .description("Start cron agents (SCREENER + MANAGER)")
  .option("--screener-only", "Start only SCREENER")
  .option("--manager-only", "Start only MANAGER")
  .action(async (opts: { screenerOnly?: boolean; managerOnly?: boolean }) => {
    const { startCli } = await import("./commands/start.js");
    await startCli(opts);
  });

program
  .command("status")
  .description("Show live agent status, ETH balance, active tokens")
  .action(async () => {
    const { statusCli } = await import("./commands/status.js");
    await statusCli(program.opts<{ json?: boolean }>());
  });

program
  .command("health")
  .description("Check runtime configuration and source readiness")
  .action(async () => {
    const { healthCli } = await import("./commands/health.js");
    await healthCli(program.opts<{ json?: boolean }>());
  });

program
  .command("tui")
  .description("Open the control-plane terminal view")
  .option("--once", "Render one snapshot and exit")
  .option("--watch", "Continuously refresh the control-plane view")
  .option("--interval-ms <ms>", "Refresh interval in milliseconds")
  .action(async (opts: { once?: boolean; watch?: boolean; intervalMs?: string }) => {
    const { tuiCli } = await import("./commands/tui.js");
    await tuiCli({
      ...program.opts<{ json?: boolean }>(),
      ...(opts.once === true ? { once: true } : {}),
      ...(opts.watch === true ? { watch: true } : {}),
      ...(opts.intervalMs ? { intervalMs: Number(opts.intervalMs) } : {}),
    });
  });

program
  .command("run <agent>")
  .description("Run one cycle of screener or manager without cron")
  .option("--timeout <minutes>", "Timeout in minutes (default: 30)", "30")
  .action(async (agent: string, opts: { timeout?: string }) => {
    const { runCli } = await import("./commands/run.js");
    await runCli(agent, { timeoutMinutes: Number.parseFloat(opts.timeout ?? "30") });
  });

// tokens subcommand
const tokensCmd = program.command("tokens").description("Manage deployed tokens");

tokensCmd
  .command("list")
  .description("List all deployed tokens")
  .option("--status <status>", "Filter: active|dead|pending")
  .action(async (opts: { status?: string }) => {
    const { tokensListCli } = await import("./commands/tokens.js");
    await tokensListCli(opts, program.opts<{ json?: boolean }>());
  });

tokensCmd
  .command("show <address>")
  .description("Show detailed info for a token")
  .action(async (address: string) => {
    const { tokensShowCli } = await import("./commands/tokens.js");
    await tokensShowCli(address, program.opts<{ json?: boolean }>());
  });

tokensCmd
  .command("blacklist <address>")
  .description("Add token to blacklist")
  .action(async (address: string) => {
    const { tokensBlacklistCli } = await import("./commands/tokens.js");
    await tokensBlacklistCli(address);
  });

// wallets subcommand
const walletsCmd = program.command("wallets").description("Manage tracked wallet pool");

walletsCmd
  .command("list")
  .description("List all tracked wallets")
  .action(async () => {
    const { walletsListCli } = await import("./commands/wallets.js");
    await walletsListCli(program.opts<{ json?: boolean }>());
  });

walletsCmd
  .command("add <address>")
  .description("Add a wallet to the pool")
  .option("--label <label>", "Wallet label")
  .option("--category <category>", "base_whale|sol_influencer|bsc_whale|known_deployer")
  .option("--tags <tags>", "Comma-separated tags")
  .action(async (address: string, opts: { label?: string; category?: string; tags?: string }) => {
    const { walletsAddCli } = await import("./commands/wallets.js");
    await walletsAddCli(address, opts);
  });

walletsCmd
  .command("remove <address>")
  .description("Remove a wallet from the pool")
  .action(async (address: string) => {
    const { walletsRemoveCli } = await import("./commands/wallets.js");
    await walletsRemoveCli(address);
  });

// claim
program
  .command("claim")
  .description("Claim LP fee rewards")
  .option("--all", "Claim from all active tokens")
  .option("--token <address>", "Claim from specific token")
  .option("--dry-run", "Simulate without broadcasting")
  .action(async (opts: { all?: boolean; token?: string; dryRun?: boolean }) => {
    const { claimCli } = await import("./commands/claim.js");
    await claimCli(opts);
  });

// gain
program
  .command("gain")
  .description("Show fee earnings summary")
  .option("--history", "Show per-token earnings history")
  .action(async (opts: { history?: boolean }) => {
    const { gainCli } = await import("./commands/gain.js");
    await gainCli(opts, program.opts<{ json?: boolean }>());
  });

// config
const configCmd = program.command("config").description("Manage configuration");

configCmd
  .command("show")
  .description("Print current config")
  .action(async () => {
    const { configShowCli } = await import("./commands/config.js");
    await configShowCli(program.opts<{ json?: boolean }>());
  });

configCmd
  .command("set <key> <value>")
  .description("Update a runtime config value (dot notation: operations.notificationLevel=silent)")
  .action(async (key: string, value: string) => {
    const { configSetCli } = await import("./commands/config.js");
    await configSetCli(key, value);
  });

configCmd
  .command("validate")
  .description("Validate all env vars and config")
  .action(async () => {
    const { configValidateCli } = await import("./commands/config.js");
    await configValidateCli();
  });

// logs
program
  .command("logs")
  .description("View agent logs")
  .option("--tail", "Follow logs in real-time")
  .option("--agent <agent>", "Filter by agent: screener|manager|main")
  .option("--date <date>", "Log date YYYY-MM-DD (default: today)")
  .action(async (opts: { tail?: boolean; agent?: string; date?: string }) => {
    const { logsCli } = await import("./commands/logs.js");
    await logsCli(opts);
  });

// ipfs
program
  .command("ipfs <action>")
  .description("Manage IPFS/Pinata assets (status|cleanup)")
  .action(async (action: string) => {
    const { ipfsStatusCli, ipfsCleanupCli } = await import("./commands/ipfs.js");
    if (action === "status") {
      await ipfsStatusCli();
    } else if (action === "cleanup") {
      await ipfsCleanupCli();
    } else {
      console.error(`Unknown ipfs action: ${action}. Use: status | cleanup`);
      process.exit(2);
    }
  });

program.parse();
