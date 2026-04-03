import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeFile, rm } from "node:fs/promises";

vi.mock("viem", async (importOriginal) => {
  const actual = await importOriginal<typeof import("viem")>();
  return {
    ...actual,
    createPublicClient: vi.fn(() => ({
      getBalance: vi.fn().mockResolvedValue(BigInt("100000000000000000")), // 0.1 ETH
    })),
    createWalletClient: vi.fn(() => ({})),
    fallback: vi.fn((transports: unknown[]) => transports[0]),
    http: vi.fn((url: string) => url),
    formatEther: actual.formatEther,
  };
});

describe("wallet", () => {
  beforeEach(async () => {
    await rm("user-config.json", { force: true });
    process.env["ALCHEMY_RPC"] = "https://mock-rpc";
    process.env["OUR_WALLET"] = "0x1234567890123456789012345678901234567890";
    process.env["PRIVATE_KEY"] =
      "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
  });

  it("getEthBalance returns ETH as string", async () => {
    const { getEthBalance } = await import("./wallet.js");
    const balance = await getEthBalance("0x1234567890123456789012345678901234567890");
    expect(Number(balance)).toBeCloseTo(0.1, 3);
  });

  it("getWalletBalanceSummary returns ETH and USD values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            currency: "ETH",
            rates: {
              USD: "3500",
            },
          },
        }),
      }),
    );

    const { getWalletBalanceSummary } = await import("./wallet.js");
    const balance = await getWalletBalanceSummary(
      "0x1234567890123456789012345678901234567890",
    );
    expect(balance.balanceETH).toBe("0.1");
    expect(balance.balanceUSD).toBeCloseTo(350, 3);
  });

  it("getOurWallet returns canonical configured address", async () => {
    const { getOurWallet } = await import("./wallet.js");
    expect(getOurWallet()).toBe("0x1234567890123456789012345678901234567890");
  });

  it("getSignerWallet uses PRIVATE_KEY by default", async () => {
    const { getSignerWallet } = await import("./wallet.js");
    expect(getSignerWallet()).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(getSignerWallet()).not.toBe("0x1234567890123456789012345678901234567890");
  });

  it("getSignerWallet prefers signerPrivateKey override from user-config", async () => {
    await writeFile(
      "user-config.json",
      JSON.stringify({
        walletOverrides: {
          signerPrivateKey:
            "0x59c6995e998f97a5a0044976f89d5f47dcf5a5d0d3f84f915f4d8a8a7981c1c2",
        },
      }),
    );
    const { getSignerWallet, getOurWallet } = await import("./wallet.js");
    expect(getSignerWallet()).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(getOurWallet()).toBe("0x1234567890123456789012345678901234567890");
    await rm("user-config.json", { force: true });
  });
});
