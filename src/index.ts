import { initializeAgentControl, setAgentControl } from "./agent-control.js";
import { runManagerCycle } from "./agents/manager.js";
import { runScreenerCycle } from "./agents/screener.js";
import { validateEnv } from "./config.js";
import { loadEnvFile } from "./env.js";
import { createLogger } from "./logger.js";
import { persistRuntimeHealthSnapshot } from "./runtime-health.js";
import { initializeSourceAlerts } from "./source-alerts.js";
import { onSourceHealthSnapshot } from "./source-health.js";
import { sendSourceAlertNotification, startTelegramBot } from "./telegram.js";
import { startDashboard, stopDashboard } from "./dashboard/server.js";
import { fetchRelayConfig } from "./relay-client.js";

const log = createLogger("index");
let shutdownStarted = false;

async function runWithCatch(name: string, fn: () => Promise<string>): Promise<string> {
  try {
    return await fn();
  } catch (err) {
    log.error({ err }, `${name} cycle failed`);
    return `${name} cycle failed`;
  }
}

async function bootstrapRemoteSecrets(): Promise<void> {
  const relayUrl = process.env["EXECUTOR_RELAY_URL"];
  if (!relayUrl) return;

  log.info({ relayUrl }, "Fetching remote environment from Cloudflare...");
  try {
    const config = await fetchRelayConfig();
    if (config) {
      for (const [key, value] of Object.entries(config)) {
        // Only inject if not already present in local env
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
      log.info("Remote environment injected successfully");
    } else {
      log.warn("Remote environment bootstrap skip or failed (empty result)");
    }
  } catch (err) {
    log.error({ err }, "Remote environment bootstrap error");
  }
}

async function main(): Promise<void> {
  loadEnvFile();
  await bootstrapRemoteSecrets();
  validateEnv(process.env as Record<string, string | undefined>);
  log.info("Starting Executor agents...");

  await initializeSourceAlerts(async (message) =>
    sendSourceAlertNotification("source-health", message),
  );
  onSourceHealthSnapshot((snapshot) => {
    void persistRuntimeHealthSnapshot({
      sources: snapshot,
    });
  });

  await initializeAgentControl({
    screener: () => runWithCatch("screener", runScreenerCycle),
    manager: () => runWithCatch("manager", runManagerCycle),
  });

  await setAgentControl({ target: "screener", action: "start" });
  await setAgentControl({ target: "manager", action: "start" });

  const dashboardPassword = process.env["DASHBOARD_PASSWORD"];
  const dashboardPort = Number(process.env["DASHBOARD_PORT"] ?? "3456");
  if (dashboardPassword) {
    await startDashboard({ password: dashboardPassword, port: dashboardPort });
    log.info({ port: dashboardPort }, "Dashboard started");
  }

  await startTelegramBot();
}

async function shutdown(signal: "SIGINT" | "SIGTERM"): Promise<void> {
  if (shutdownStarted) return;
  shutdownStarted = true;
  log.info({ signal }, "Shutting down Executor");
  try {
    if (process.env["DASHBOARD_PASSWORD"]) await stopDashboard();
    const { shutdownAgentControl } = await import("./agent-control.js");
    await shutdownAgentControl();
  } catch (err) {
    log.error({ err, signal }, "Executor shutdown failed");
  } finally {
    process.exit(0);
  }
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("unhandledRejection", (reason) => {
  log.error({ reason }, "Unhandled promise rejection");
  // do not exit — let running agents finish; next cycle will retry
});

main().catch((err: unknown) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
