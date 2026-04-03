import { initializeAgentControl, setAgentControl } from "../../agent-control.js";
import { runManagerCycle } from "../../agents/manager.js";
import { runScreenerCycle } from "../../agents/screener.js";
import { validateEnv } from "../../config.js";
import { createLogger } from "../../logger.js";
import { persistRuntimeHealthSnapshot } from "../../runtime-health.js";
import { initializeSourceAlerts } from "../../source-alerts.js";
import { onSourceHealthSnapshot } from "../../source-health.js";
import { sendSourceAlertNotification, startTelegramBot } from "../../telegram.js";

const log = createLogger("cli-start");
let shutdownStarted = false;

async function runWithCatch(name: string, fn: () => Promise<string>): Promise<string> {
  try {
    return await fn();
  } catch (err) {
    log.error({ err }, `${name} cycle failed`);
    return `${name} cycle failed`;
  }
}

async function shutdown(signal: "SIGINT" | "SIGTERM"): Promise<void> {
  if (shutdownStarted) return;
  shutdownStarted = true;
  log.info({ signal }, "Shutting down Executor CLI runtime");
  try {
    const { shutdownAgentControl } = await import("../../agent-control.js");
    await shutdownAgentControl();
  } catch (err) {
    log.error({ err, signal }, "Executor CLI shutdown failed");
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

export async function startCli(opts: {
  screenerOnly?: boolean;
  managerOnly?: boolean;
}): Promise<void> {
  validateEnv(process.env as Record<string, string | undefined>);
  console.log("Starting Executor agents...");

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
  await setAgentControl({ target: "manager", action: "pause" });

  if (!opts.managerOnly) {
    try {
      await setAgentControl({ target: "screener", action: "start" });
    } catch (err) {
      log.error({ err }, "Screener start error");
    }
    console.log("✓ SCREENER started (every 5 minutes)");
  }

  if (!opts.screenerOnly) {
    console.log(
      "✓ MANAGER available (manual by default; use /runagent manager or /resumeagent manager when needed)",
    );
  }

  await startTelegramBot();

  console.log("Executor running. Press Ctrl+C to stop.");
  await new Promise(() => {}); // keep alive
}
