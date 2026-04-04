import { beforeEach, describe, expect, it } from "vitest";
import { getSourceHealth, resetSourceHealth, sourceHealth } from "./source-health.js";

describe("sourceHealth", () => {
  beforeEach(() => {
    resetSourceHealth();
  });

  it("tracks healthy and degraded sources with retry timing", () => {
    sourceHealth.markSuccess("twitter");
    sourceHealth.markFailure("gmgn", "403 forbidden", Date.now() + 60_000);

    const snapshot = getSourceHealth();

    expect(snapshot.twitter).toEqual(
      expect.objectContaining({
        source: "twitter",
        status: "healthy",
        consecutiveFailures: 0,
      }),
    );
    expect(snapshot.gmgn).toEqual(
      expect.objectContaining({
        source: "gmgn",
        status: "cooldown",
        consecutiveFailures: 1,
        lastError: "403 forbidden",
      }),
    );
    expect(snapshot.zora).toEqual(
      expect.objectContaining({
        source: "zora",
        status: "idle",
      }),
    );
    expect(snapshot.gmgn.nextRetryAt).toBeGreaterThan(Date.now());
  });
});
