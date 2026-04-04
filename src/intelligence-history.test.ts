import { rm } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, test } from "vitest";
import { IntelligenceHistory } from "./intelligence-history.js";
import type { MarketIntelligence } from "./types.js";

const TEST_FILE = "data/test-intelligence-history.json";

const intelligence: MarketIntelligence = {
  currentMeta: ["ai", "base"],
  emergingMeta: ["stablecoin"],
  nextWaveHypotheses: ["stablecoin looks early"],
  lessonSignals: ["AI deploys still winning"],
  priorityFocus: ["ai: deploy fast"],
  avoidTags: ["bsc"],
  metaBoard: [],
  narrativeClusters: [],
  triggerPhrases: [],
  operatorConfidence: {
    mode: "balanced",
    score: 58,
    rationale: "Signals are mixed but still tradable.",
  },
};

describe("IntelligenceHistory", () => {
  beforeEach(async () => {
    await rm(TEST_FILE, { force: true });
  });

  afterEach(async () => {
    await rm(TEST_FILE, { force: true });
  });

  it("records only one snapshot per day", async () => {
    const history = new IntelligenceHistory(TEST_FILE);
    await history.recordSnapshotIfNeeded(intelligence, new Date("2026-03-29T07:00:00+07:00"));
    await history.recordSnapshotIfNeeded(intelligence, new Date("2026-03-29T08:00:00+07:00"));

    const snapshots = await history.listSnapshots();
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.currentMeta).toEqual(["ai", "base"]);
  });
});

describe("snapshot retention", () => {
  test("pruneOldSnapshots keeps only latest 90 entries", async () => {
    // Create instance — use a temp path that won't conflict
    const hist = new IntelligenceHistory(`data/intel-test-${Date.now()}.json`);
    // Inject 95 snapshots directly
    for (let i = 0; i < 95; i++) {
      const date = new Date(2024, 0, i + 1);
      await hist.recordSnapshotIfNeeded(intelligence, date);
    }
    await hist.pruneOldSnapshots();
    const snapshots = await hist.listSnapshots();
    expect(snapshots).toHaveLength(90);
  });
});
