import { mkdirSync } from "node:fs";
import { join } from "node:path";
import pino from "pino";

mkdirSync("logs", { recursive: true });

const today = new Date().toISOString().slice(0, 10);
const logFile = join("logs", `${today}.log`);

const base = pino(
  {
    level: process.env.LOG_LEVEL ?? "info",
    timestamp: pino.stdTimeFunctions.isoTime,
  },
  pino.multistream([
    { stream: process.stdout },
    { stream: pino.destination({ dest: logFile, sync: false, mkdir: true }) },
  ]),
);

export function createLogger(agent: string) {
  return base.child({ agent });
}

export const logger = createLogger("main");
