import { describe, expect, it } from "vitest";
import type {
  AgentRole,
  DeployedToken,
  Lesson,
  ToolResult,
  TrackedWallet,
  TrendingToken,
} from "./types.js";

describe("types", () => {
  it("ToolResult discriminated union narrows correctly", () => {
    const ok: ToolResult<number> = { success: true, data: 42 };
    const err: ToolResult<number> = { success: false, error: "fail" };
    if (ok.success) expect(ok.data).toBe(42);
    if (!err.success) expect(err.error).toBe("fail");
  });

  it("DeployedToken status covers expected values", () => {
    const statuses: DeployedToken["status"][] = ["active", "dead", "pending"];
    expect(statuses).toHaveLength(3);
  });

  it("AgentRole covers all roles", () => {
    const roles: AgentRole[] = ["SCREENER", "MANAGER", "GENERAL"];
    expect(roles).toHaveLength(3);
  });

  it("TrendingToken structure is correct", () => {
    const token: TrendingToken = {
      chain: "base",
      address: "0x123",
      symbol: "TEST",
      name: "Test Token",
      volume1h: 100,
      swaps1h: 50,
      holderCount: 1000,
      marketCap: 1000000,
      priceChange1h: 5.5,
      source: "base",
    };
    expect(token.symbol).toBe("TEST");
  });

  it("Lesson type has correct structure", () => {
    const lesson: Lesson = {
      id: "lesson-1",
      outcome: "profitable",
      content: "test content",
      role: "SCREENER",
      pinned: true,
      createdAt: 1234567890,
      confidence: 0.95,
    };
    expect(lesson.id).toBe("lesson-1");
  });

  // Verify TrackedWallet is importable
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  type _TrackedWalletCheck = TrackedWallet;
});
