import { expect } from "chai";
import { EndpointRejected, HeadTracker, RPC_LIMITS, RpcUnavailable, crossCheck, failover, guard, type Endpoint } from "../web/lib/rpc";

// Several QIE nodes, none of them trusted. These tests drive the guard, the failover and the cross-check with scripted nodes, so every
// outage, wrong chain, stale node and contradiction is exercised without a network.

type Script = { chain?: number; head?: bigint; hash?: string; down?: boolean; revert?: boolean; value?: unknown; unknownBlock?: boolean; chainFailsFirst?: boolean };
const hex = (n: bigint | number) => "0x" + n.toString(16);
function node(url: string, s: Script = {}): Endpoint & { calls: string[]; script: Script } {
  const calls: string[] = [];
  let chainCalls = 0;
  const script = s;
  return {
    url, calls, script,
    request: async ({ method }) => {
      calls.push(method);
      if (script.down) throw new Error("connect ETIMEDOUT");
      if (method === "eth_chainId") { if (script.chainFailsFirst && chainCalls++ === 0) throw new Error("socket hang up"); return hex(script.chain ?? 1990); }
      if (method === "eth_blockNumber") return hex(script.head ?? 1000n);
      if (method === "eth_getBlockByNumber") return script.unknownBlock ? null : { hash: script.hash ?? "0xaaaa" };
      if (script.revert) throw Object.assign(new Error("execution reverted"), { code: 3 });
      return script.value ?? "0x01";
    },
  };
}
const asks = (n: { calls: string[] }, method: string) => n.calls.filter((m) => m === method).length;
const A = "https://rpc-a.example", B = "https://rpc-b.example", C = "https://rpc-c.example", D = "https://rpc-d.example";
const noSleep = async () => undefined;
const guarded = (n: ReturnType<typeof node>, tracker: HeadTracker, primary = false, now: () => number = () => 0): Endpoint => ({ url: n.url, request: guard(n.request, { url: n.url, chainId: 1990, tracker, primary, now }) });

describe("web/lib/rpc: guard, one node at a time", () => {
  it("lets a node answer only after it has reported the chain this build is for, and asks once", async () => {
    const n = node(A), g = guarded(n, new HeadTracker(), true);
    await g.request({ method: "eth_call" }); await g.request({ method: "eth_call" }); await g.request({ method: "eth_call" });
    expect(asks(n, "eth_chainId")).to.equal(1);
    expect(asks(n, "eth_call")).to.equal(3);
    expect(n.calls[0]).to.equal("eth_chainId");
  });

  it("never lets a node on another chain answer, and remembers it", async () => {
    const n = node(A, { chain: 1 }), g = guarded(n, new HeadTracker(), true);
    for (let i = 0; i < 3; i++) {
      let err: unknown;
      try { await g.request({ method: "eth_call" }); } catch (e) { err = e; }
      expect(err).to.be.instanceOf(EndpointRejected);
      expect((err as EndpointRejected).permanent).to.equal(true);
      expect((err as Error).message).to.match(/reports chain 1, not 1990/);
    }
    expect(asks(n, "eth_chainId")).to.equal(1); // condemned once, not asked again
    expect(asks(n, "eth_call")).to.equal(0);    // and nothing else it said was ever used
  });

  it("does not condemn a node for one failed chain check: that was the network, not the node", async () => {
    const n = node(A, { chainFailsFirst: true }), g = guarded(n, new HeadTracker(), true);
    let first: unknown;
    try { await g.request({ method: "eth_call" }); } catch (e) { first = e; }
    expect(first).to.be.instanceOf(Error);
    expect(first).to.not.be.instanceOf(EndpointRejected);
    expect(await g.request({ method: "eth_call" })).to.equal("0x01");
  });

  it("refuses a fallback node that is far behind the newest block any node has reported, and accepts it again once it has caught up", async () => {
    const tracker = new HeadTracker();
    tracker.seen(10_000n);
    const lagging = node(B, { head: 10_000n - BigInt(RPC_LIMITS.maxBehindBlocks) - 1n });
    let t = 0;
    const g = guarded(lagging, tracker, false, () => t);
    let err: unknown;
    try { await g.request({ method: "eth_call" }); } catch (e) { err = e; }
    expect(err).to.be.instanceOf(EndpointRejected);
    expect((err as EndpointRejected).permanent).to.equal(false);
    expect((err as Error).message).to.match(/blocks behind/);
    expect(asks(lagging, "eth_call")).to.equal(0);
    lagging.script.head = 9_990n; // within the allowance now
    expect(await g.request({ method: "eth_call" })).to.equal("0x01");
    // the height check stays valid for a while, so a busy page does not ask for the height on every call
    await g.request({ method: "eth_call" });
    expect(asks(lagging, "eth_blockNumber")).to.equal(2);
    t += RPC_LIMITS.recheckHeadMs + 1;
    await g.request({ method: "eth_call" });
    expect(asks(lagging, "eth_blockNumber")).to.equal(3);
  });

  it("does not height-check the node it was configured to use first", async () => {
    const tracker = new HeadTracker();
    tracker.seen(50_000n);
    const n = node(A, { head: 1n });
    await guarded(n, tracker, true).request({ method: "eth_call" });
    expect(asks(n, "eth_blockNumber")).to.equal(0);
  });
});

describe("web/lib/rpc: failover", () => {
  it("answers from the first node and leaves the others alone", async () => {
    const a = node(A), b = node(B);
    const req = failover([a, b], { sleep: noSleep });
    expect(await req({ method: "eth_call" })).to.equal("0x01");
    expect(b.calls.length).to.equal(0);
  });

  it("skips a node that is down, and the next request asks the node that worked first", async () => {
    const a = node(A, { down: true }), b = node(B);
    const used: string[] = [];
    const req = failover([a, b], { sleep: noSleep, onUse: (u) => used.push(u) });
    await req({ method: "eth_call" });
    await req({ method: "eth_call" });
    expect(used).to.deep.equal([B, B]);
    expect(a.calls.length).to.equal(1); // asked once, not again while the other works
  });

  it("does not take a revert to another node: the node answered, and every node would say the same", async () => {
    const a = node(A, { revert: true }), b = node(B);
    const req = failover([a, b], { sleep: noSleep });
    let err: unknown;
    try { await req({ method: "eth_call" }); } catch (e) { err = e; }
    expect((err as { code?: number }).code).to.equal(3);
    expect(b.calls.length).to.equal(0);
  });

  it("takes a local test node's wording of a revert as an answer too, and an internal error that is not a revert to the next node", async () => {
    const worded = { request: async () => { throw Object.assign(new Error("Error: Transaction reverted: function selector was not recognized"), { code: -32603 }); }, url: A } as Endpoint;
    const b = node(B);
    let err: unknown;
    try { await failover([worded, b], { sleep: noSleep })({ method: "eth_call" }); } catch (e) { err = e; }
    expect((err as Error).message).to.match(/Transaction reverted/);
    expect(b.calls.length).to.equal(0);                       // a revert is not an outage: the second node was never asked
    const internal = { request: async () => { throw Object.assign(new Error("internal error"), { code: -32603 }); }, url: A } as Endpoint;
    const c = node(B, { value: "0x2a" });
    expect(await failover([internal, c], { sleep: noSleep })({ method: "eth_call" })).to.equal("0x2a"); // a node's own trouble is not an answer
  });

  it("says every node's problem when none answers, with bounded attempts, and never returns an empty result", async () => {
    const a = node(A, { down: true }), b = node(B, { down: true });
    const req = failover([a, b], { sleep: noSleep });
    let err: unknown, out: unknown = "not reached";
    try { out = await req({ method: "eth_getLogs" }); } catch (e) { err = e; }
    expect(out).to.equal("not reached");
    expect(err).to.be.instanceOf(RpcUnavailable);
    expect((err as Error).message).to.match(/rpc-a\.example: connect ETIMEDOUT; rpc-b\.example: connect ETIMEDOUT/);
    expect((err as Error).message).to.match(/connection problem, not information about the chain/);
    expect(a.calls.length + b.calls.length).to.equal(2); // two nodes: each asked once
  });

  it("gives a single configured node a second try, and no more", async () => {
    const a = node(A, { down: true });
    const req = failover([a], { sleep: noSleep });
    let err: unknown;
    try { await req({ method: "eth_call" }); } catch (e) { err = e; }
    expect(err).to.be.instanceOf(RpcUnavailable);
    expect(a.calls.length).to.equal(2);
  });

  it("works through guarded nodes: a node on the wrong chain is skipped for the one that is right", async () => {
    const tracker = new HeadTracker();
    const wrong = node(A, { chain: 56 }), right = node(B);
    const req = failover([guarded(wrong, tracker, true), guarded(right, tracker)], { sleep: noSleep });
    expect(await req({ method: "eth_call" })).to.equal("0x01");
    expect(asks(wrong, "eth_call")).to.equal(0);
  });
});

describe("web/lib/rpc: cross-checking figures that matter", () => {
  const read = async (request: Endpoint["request"], block: bigint) => ({ block, v: await request({ method: "eth_call" }) });

  it("agrees when two nodes return the same block hash and the same figures, and says which block and how long each took", async () => {
    let t = 0;
    const now = () => (t += 7);
    const r = await crossCheck([node(A, { head: 1000n, hash: "0xaa" }), node(B, { head: 1001n, hash: "0xaa" })], 1990, read, { now });
    expect(r.agreement).to.equal("agreed");
    expect(r.block).to.equal(998n); // the lowest head, minus the lag: a block both nodes have
    expect(r.value).to.deep.equal({ block: 998n, v: "0x01" });
    expect(r.sources.every((s) => s.ok && s.blockHash === "0xaa" && (s.ms ?? 0) > 0)).to.equal(true);
  });

  it("reads the same block on every node", async () => {
    const seen: bigint[] = [];
    await crossCheck([node(A, { head: 500n }), node(B, { head: 520n })], 1990, async (_r, block) => { seen.push(block); return 1; });
    expect(seen).to.deep.equal([498n, 498n]);
  });

  it("reports a contradiction in the figures as a contradiction and shows no figure", async () => {
    const r = await crossCheck([node(A, { value: "0x01" }), node(B, { value: "0x02" })], 1990, read);
    expect(r.agreement).to.equal("disagree");
    expect(r.value).to.equal(undefined);
    expect(r.note).to.match(/Nothing is shown as true/);
  });

  it("reports different block hashes for the same block as a contradiction, even when the figures match", async () => {
    const r = await crossCheck([node(A, { hash: "0xaa" }), node(B, { hash: "0xbb" })], 1990, async () => 1);
    expect(r.agreement).to.equal("disagree");
    expect(r.value).to.equal(undefined);
  });

  it("falls back to one source, says so, and names the node, when the other is down", async () => {
    const r = await crossCheck([node(A), node(B, { down: true })], 1990, read);
    expect(r.agreement).to.equal("single-source");
    expect(r.value).to.not.equal(undefined);
    expect(r.note).to.match(/one node \(rpc-a\.example\)/);
    expect(r.sources.find((s) => s.url === B)?.ok).to.equal(false);
  });

  it("leaves out a node on the wrong chain: it takes no part in the comparison", async () => {
    const r = await crossCheck([node(A), node(B, { chain: 1, value: "0x99" })], 1990, read);
    expect(r.agreement).to.equal("single-source");
    expect((r.value as { v: string }).v).to.equal("0x01");
    expect(r.sources.find((s) => s.url === B)?.problem).to.match(/reports chain 1, not 1990/);
  });

  it("is unavailable when no node answers, and when the nodes cannot answer at the snapshot block", async () => {
    expect((await crossCheck([node(A, { down: true }), node(B, { down: true })], 1990, read)).agreement).to.equal("unavailable");
    const r = await crossCheck([node(A, { unknownBlock: true }), node(B, { unknownBlock: true })], 1990, read);
    expect(r.agreement).to.equal("unavailable");
  });

  it("asks at most three nodes", async () => {
    const nodes = [node(A), node(B), node(C), node(D)];
    await crossCheck(nodes, 1990, read);
    expect(nodes[3].calls.length).to.equal(0);
  });
});
