import { describe, expect, it } from "vitest";
import { createLogger } from "./logger.js";

describe("createLogger", () => {
  it("returns logger with standard methods", () => {
    const log = createLogger("SCREENER");
    expect(typeof log.info).toBe("function");
    expect(typeof log.error).toBe("function");
    expect(typeof log.warn).toBe("function");
    expect(typeof log.debug).toBe("function");
  });

  it("creates child logger with agent context", () => {
    const log = createLogger("MANAGER");
    expect(log).toBeDefined();
  });
});
