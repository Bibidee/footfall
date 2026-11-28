import { expect } from "chai";
import { verifyDeployment } from "../web/lib/netcheck";

// The deployment check compares what the build is configured for with what the chain reports. These tests give it a scripted RPC, so
// every disagreement and every outage is exercised without a network.

const FF = "0x5f76accd3f22a8d94e5b34f00858646717c6a471" as const;
const QUSDC = "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5" as const;
const OTHER = "0x1111111111111111111111111111111111111111" as const;

type World = { chainId?: number | "fail"; code?: string | "fail"; token?: string | "fail"; decimals?: number | "fail" };
function read(w: World) {
  return {
    address: FF,
    token: async () => { if (w.token === "fail") throw new Error("rpc"); return (w.token ?? QUSDC) as `0x${string}`; },
    publicClient: {
      request: async ({ method }: { method: string }) => {
        if (method === "eth_chainId") { if (w.chainId === "fail") throw new Error("rpc"); return "0x" + (w.chainId ?? 1990).toString(16); }
        if (method === "eth_getCode") { if (w.code === "fail") throw new Error("rpc"); return w.code ?? "0x6080604052"; }
        throw new Error("unexpected " + method);
      },
      readContract: async () => { if (w.decimals === "fail") throw new Error("rpc"); return w.decimals ?? 6; },
    },
  } as never;
}
const run = (w: World, over: { chainId?: number; name?: string } = {}) =>
  verifyDeployment({ read: read(w), chainId: over.chainId ?? 1990, chainName: over.name ?? "QIE Mainnet", expectedToken: QUSDC, decimals: 6, now: (() => { let t = 1000; return () => (t += 5); })() });
const by = (r: Awaited<ReturnType<typeof run>>, id: string) => r.checks.find((c) => c.id === id)!;

describe("web/lib/netcheck: is this page talking to what it says it is", () => {
  it("passes every check for the real mainnet configuration, and says how long it took", async () => {
    const r = await run({});
    expect(r.ok).to.equal(true);
    expect(r.failed).to.equal(false);
    expect(r.mainnet).to.equal(true);
    expect(r.checks.map((c) => c.id)).to.deep.equal(["rpc-chain", "contract-code", "token", "decimals", "environment"]);
    expect(r.ms).to.be.greaterThan(0);
  });

  it("fails loudly when the RPC is on another chain than the build is configured for", async () => {
    const r = await run({ chainId: 1 });
    expect(by(r, "rpc-chain").ok).to.equal(false);
    expect(by(r, "rpc-chain").detail).to.match(/reports chain 1 but this build is configured for chain 1990/);
    expect(r.failed).to.equal(true);
    expect(r.ok).to.equal(false);
  });

  it("fails when there is no contract at the configured address", async () => {
    const r = await run({ code: "0x" });
    expect(by(r, "contract-code").ok).to.equal(false);
    expect(by(r, "contract-code").detail).to.match(/no contract code/);
  });

  it("fails when a mainnet build's contract settles in a token that is not QUSDC", async () => {
    const r = await run({ token: OTHER });
    expect(by(r, "token").ok).to.equal(false);
    expect(by(r, "token").detail).to.match(/not the QUSDC address/);
  });

  it("fails when the token does not have the six decimals the app assumes", async () => {
    const r = await run({ decimals: 18 });
    expect(by(r, "decimals").ok).to.equal(false);
    expect(by(r, "decimals").detail).to.match(/18 decimals but this app formats amounts for 6/);
  });

  it("an RPC that does not answer gives unknown checks, never passing ones", async () => {
    const r = await run({ chainId: "fail", code: "fail", token: "fail", decimals: "fail" });
    expect(r.checks.filter((c) => c.id !== "environment").every((c) => c.ok === undefined)).to.equal(true);
    expect(r.ok).to.equal(false);
    expect(r.failed).to.equal(false); // not knowing is not the same as a mismatch
  });

  it("a test environment is labelled as one and is not asked for the QUSDC address", async () => {
    const r = await run({ chainId: 31337, token: OTHER }, { chainId: 31337, name: "Local test chain" });
    expect(r.mainnet).to.equal(false);
    expect(by(r, "environment").detail).to.match(/test environment .*Nothing here is QIE Mainnet activity/);
    expect(by(r, "token").ok).to.equal(true);
    expect(by(r, "token").detail).to.match(/Test token/);
  });

  it("reads the chain id numerically, whatever the letter case of the hex the wallet or RPC returns", async () => {
    const upper = { ...(read({}) as unknown as Record<string, unknown>), publicClient: { request: async ({ method }: { method: string }) => (method === "eth_chainId" ? "0x7C6" : "0x6080"), readContract: async () => 6 } } as never;
    const r = await verifyDeployment({ read: upper, chainId: 1990, chainName: "QIE Mainnet", expectedToken: QUSDC, decimals: 6 });
    expect(by(r, "rpc-chain").ok).to.equal(true);
  });
});
