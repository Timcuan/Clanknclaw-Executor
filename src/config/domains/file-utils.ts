import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

function isNodeError(value: unknown): value is NodeJS.ErrnoException {
  return value instanceof Error;
}

export async function loadJsonConfigFile<T>(
  rootDir: string,
  relativePath: string,
  schema: z.ZodType<T>,
  fallback: T,
): Promise<T> {
  try {
    const file = await readFile(join(rootDir, relativePath), "utf-8");
    return schema.parse(JSON.parse(file) as unknown);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}
