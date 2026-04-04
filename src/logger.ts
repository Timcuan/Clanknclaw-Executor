import { mkdirSync } from "node:fs";
import { join } from "node:path";
import pino from "pino";

mkdirSync("logs", { recursive: true });

const today = new Date().toISOString().slice(0, 10);
const logFile = join("logs", `${today}.log`);

const disableFileLogging = process.env.DISABLE_FILE_LOGGING === "true" || process.env.NODE_ENV === "test";

const streams: { stream: NodeJS.WritableStream | pino.DestinationStream }[] = [{ stream: process.stdout }];

if (!disableFileLogging) {
  streams.push({
    stream: pino.destination({ dest: logFile, sync: false, mkdir: true }),
  });
}

const base = pino(
  {
    level: process.env.LOG_LEVEL ?? "info",
    timestamp: pino.stdTimeFunctions.isoTime,
  },
  pino.multistream(streams),
);

export function createLogger(agent: string) {
  return base.child({ agent });
}

export const logger = createLogger("main");
