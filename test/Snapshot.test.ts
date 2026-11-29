import { expect } from "chai";
import { encodeAbiParameters, encodeEventTopics, type Address } from "viem";
import { footfallAbi, type Footfall } from "../helper";
import { buildView, clearStateCaches, loadState, SnapshotInconsistent, type ChainState } from "../web/lib/data";
import { loadHistory, type History } from "../web/lib/history";
import { RefreshGate } from "../web/lib/refresh";

// The programme page shows contract state, and a report is evidence. Both must come from ONE block. These tests drive loadState with a
// scripted chain in which a payment, an activation and a claim land while the page is being read, and check that nothing from a later
// block is mixed in, nothing is silently substituted, and no cache can carry a later block into an earlier snapshot.

const w = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const hash = (n: number, salt = 0) => `0x${(n * 1000 + salt).toString(16).padStart(64, "0")}` as `0x${string}`;
const CONTRACT = w(0xc0), M = [w(0x11), w(0x12), w(0x13)], PAYER = w(0xa1);
const S = 1_000_000;

type MerchantS = { enrolled: boolean; activated: boolean; firstPaidAt: bigint; activatedAt: bigint; firstInvoiceId: bigint; activationInvoiceId: bigint; paidCount: number };
type St = { activated: number; tiers: [number, number]; escrow: [bigint, bigint, bigint, bigint, bigint, bigint]; merchants: MerchantS[]; invoices: Record<string, { merchant: Address; amount: bigint; paid: boolean; payer: Address; paidAt: bigint }> };
const none: MerchantS = { enrolled: true, activated: false, firstPaidAt: 0n, activatedAt: 0n, firstInvoiceId: 0n, activationInvoiceId: 0n, paidCount: 0 };
const inv = (merchant: Address, paidAt: number) => ({ merchant, amount: 500_000n, paid: true, payer: PAYER, paidAt: BigInt(paidAt) });

/** State at block 100: one merchant has paid once. At block 101 its second payment landed: activated, tier 1 earned. At 102 the claim landed. */
const STATES: Record<string, St> = {
  "100": { activated: 0, tiers: [0, 0], escrow: [25n, 0n, 25n, 0n, 0n, 25n], merchants: [{ ...none, firstPaidAt: BigInt(S), firstInvoiceId: 1n, paidCount: 1 }, none, none], invoices: { "1": inv(M[0], S) } },
  "101": { activated: 1, tiers: [1, 0], escrow: [25n, 5n, 20n, 0n, 0n, 25n], merchants: [{ ...none, activated: true, firstPaidAt: BigInt(S), activatedAt: BigInt(S + 1005), firstInvoiceId: 1n, activationInvoiceId: 2n, paidCount: 2 }, none, none], invoices: { "1": inv(M[0], S), "2": inv(M[0], S + 1005) } },
  "102": { activated: 1, tiers: [2, 0], escrow: [25n, 0n, 20n, 5n, 0n, 20n], merchants: [{ ...none, activated: true, firstPaidAt: BigInt(S), activatedAt: BigInt(S + 1005), firstInvoiceId: 1n, activationInvoiceId: 2n, paidCount: 2 }, none, none], invoices: { "1": inv(M[0], S), "2": inv(M[0], S + 1005) } },
};

class FakeChain {
  head = 100n;
  chainId = 1990;
  hashes = new Map<string, `0x${string}`>();
  /** Called before every contract read: lets a test make the chain move while the page is reading. */
  onRead?: (n: number) => void;
  /** Make every read from this call on fail. */
  failFrom?: number;
  reads: { fn: string; block: bigint | undefined }[] = [];
  blockAsks: (bigint | string)[] = [];
  /** Rewrites a block's hash after it was first read (a reorganisation). */
  reorgAfterFirstRead = false;
  private reads2 = 0;
  hashOf(n: bigint) { return this.hashes.get(n.toString()) ?? hash(Number(n)); }
  state(at: bigint | undefined): St { const k = (at ?? this.head).toString(); const s = STATES[k]; if (!s) throw new Error(`header not found: ${k}`); return s; }
  private tick(fn: string, at?: { blockNumber?: bigint }) {
    this.reads.push({ fn, block: at?.blockNumber });
    this.onRead?.(this.reads.length);
    if (this.failFrom !== undefined && this.reads.length >= this.failFrom) throw new Error("rpc: connection refused");
  }
  get read(): Footfall {
    const c = this;
    const rd = <T,>(fn: string, at: { blockNumber?: bigint } | undefined, f: (s: St) => T): Promise<T> => { c.tick(fn, at); return Promise.resolve(f(c.state(at?.blockNumber))); };
    return {
      address: CONTRACT,
      publicClient: {
        chain: { id: c.chainId },
        getChainId: async () => c.chainId,
        async getBlock(arg?: { blockNumber?: bigint; blockTag?: string }) {
          c.blockAsks.push(arg?.blockNumber ?? arg?.blockTag ?? "latest");
          const number = arg?.blockNumber ?? c.head;
          const key = number.toString();
          const h = c.reorgAfterFirstRead ? hash(Number(number), ++c.reads2) : c.hashOf(number); // a different hash every time it is asked
          return { number, hash: h, timestamp: BigInt(S + Number(number) * 10) };
        },
      },
      getProgram: (_id: bigint, at?: { blockNumber?: bigint }) => rd("getProgram", at, (s) => ({ terms: { threshold1: 1, threshold2: 2 }, activatedCount: s.activated, rosterSize: 3, policyHash: hash(1) })),
      getRoster: (_id: bigint, at?: { blockNumber?: bigint }) => rd("getRoster", at, () => M),
      escrow: (_id: bigint, at?: { blockNumber?: bigint }) => rd("escrow", at, (s) => s.escrow),
      tierState: (_id: bigint, tier: 1 | 2, at?: { blockNumber?: bigint }) => rd("tierState", at, (s) => s.tiers[tier - 1]),
      getMerchant: (_id: bigint, who: Address, at?: { blockNumber?: bigint }) => rd("getMerchant", at, (s) => s.merchants[M.indexOf(who)]),
      getInvoice: (_id: bigint, iid: bigint, at?: { blockNumber?: bigint }) => rd("getInvoice", at, (s) => ({ ...(s.invoices[iid.toString()] ?? { merchant: w(0), amount: 0n, paid: false, payer: w(0), paidAt: 0n }), createdAt: 0n, refHash: hash(0) })),
    } as unknown as Footfall;
  }
}

const fresh = () => { clearStateCaches(); return new FakeChain(); };

describe("web/lib/data: one programme read at one block", () => {
  it("names its snapshot (chain, block number, hash, block time, retrieval time) and says the hash was read again", async () => {
    const c = fresh();
    const s = await loadState(c.read, 1n);
    expect(s.snapshot).to.deep.include({ chainId: 1990, number: 100n, hash: hash(100), timestamp: S + 1000, hashRechecked: true });
    expect(s.chainBlock).to.equal(100n);
    expect(s.chainNow).to.equal(S + 1000);
    expect(s.snapshot.retrievedAt).to.be.greaterThan(0);
  });

  it("pins every contract read to the snapshot block: none is asked of 'latest'", async () => {
    const c = fresh();
    await loadState(c.read, 1n);
    expect(c.reads.length).to.be.greaterThan(6);
    expect(c.reads.every((r) => r.block === 100n), JSON.stringify(c.reads.map((r) => [r.fn, String(r.block)]))).to.equal(true);
  });

  it("an activation that lands while the page is reading does not leak into the snapshot", async () => {
    const c = fresh();
    c.onRead = (n) => { if (n === 3) c.head = 101n; }; // after the snapshot was chosen and some reads were made, a block arrives
    const s = await loadState(c.read, 1n);
    expect(s.chainBlock).to.equal(100n);
    expect(s.program.activatedCount).to.equal(0);
    expect(s.tiers).to.deep.equal([0, 0]);
    expect(s.merchants[0].activated).to.equal(false);
    expect(s.escrow.earned).to.equal(0n);
    expect(s.escrow.locked).to.equal(25n);
  });

  it("a claim landing mid-read cannot show a claimed tier beside the earlier escrow", async () => {
    const c = fresh(); c.head = 101n;
    c.onRead = (n) => { if (n === 2) c.head = 102n; };
    const s = await loadState(c.read, 1n);
    expect(s.chainBlock).to.equal(101n);
    expect(s.tiers[0]).to.equal(1);          // earned, not yet claimed, at 101
    expect(s.escrow.claimed).to.equal(0n);
    expect(s.escrow.earned).to.equal(5n);    // consistent with the tier above
  });

  it("can be asked for a specific block, and then reads exactly that block even if the chain is further on", async () => {
    const c = fresh(); c.head = 102n;
    const s = await loadState(c.read, 1n, { blockNumber: 101n });
    expect(s.chainBlock).to.equal(101n);
    expect(s.tiers).to.deep.equal([1, 0]);
    expect(c.reads.every((r) => r.block === 101n)).to.equal(true);
    expect(c.blockAsks[0]).to.equal(101n);
  });

  it("history stops at the snapshot: an event from a later block is not shown", async () => {
    const c = fresh();
    const s = await loadState(c.read, 1n);
    const ev = (block: bigint, name: string) => ({ name, tx: hash(Number(block), 7), block, logIndex: 0, time: S, args: { programId: 1n, invoiceId: 9n, merchant: M[0], payer: PAYER, amount: 1n } });
    const h = { events: [ev(99n, "InvoicePaid"), ev(100n, "InvoicePaid"), ev(101n, "MerchantActivated"), ev(102n, "Claimed")], source: "rpc", complete: true, scannedTo: 102n } as History;
    const v = buildView(s, h);
    expect(v.events.map((e) => e.block)).to.deep.equal([99n, 100n]);
    expect(v.snapshot.number).to.equal(100n);
  });

  it("the RPC log query is capped at the snapshot block and drops anything the node returns beyond it", async () => {
    const topics = (name: "InvoicePaid" | "Claimed", extra: object) => encodeEventTopics({ abi: footfallAbi, eventName: name, args: extra as never });
    const paid = (block: bigint, iid: bigint) => ({ blockNumber: `0x${block.toString(16)}`, logIndex: "0x0", transactionHash: hash(Number(block), 5), data: encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [PAYER, 5n]), topics: topics("InvoicePaid", { programId: 1n, invoiceId: iid, merchant: M[0] }) });
    const asked: { from: string; to: string }[] = [];
    const read = { address: CONTRACT, publicClient: {
      getBlockNumber: async () => { throw new Error("must not ask for the head when a snapshot block is given"); },
      async getBlock({ blockNumber }: { blockNumber: bigint }) { return { timestamp: BigInt(S + Number(blockNumber) * 10) }; },
      async request({ params }: { params: [{ fromBlock: string; toBlock: string }] }) { asked.push({ from: params[0].fromBlock, to: params[0].toBlock }); return [paid(99n, 1n), paid(100n, 2n), paid(101n, 3n)]; },
    } } as unknown as Footfall;
    const h = await loadHistory(read, 1n, undefined, 100n);
    expect(asked.length).to.be.greaterThan(0);
    expect(asked.every((a) => BigInt(a.to) <= 100n)).to.equal(true);
    expect(h.events.map((e) => e.block)).to.deep.equal([99n, 100n]);
    expect(h.snapshotBlock).to.equal(100n);
  });

  it("an RPC failure mid-read is retried a bounded number of times and then thrown: no half-read state, no other source", async () => {
    const c = fresh();
    c.failFrom = 4;
    let err: unknown;
    try { await loadState(c.read, 1n); } catch (e) { err = e; }
    expect(String(err)).to.match(/connection refused/);
    const snapshots = c.blockAsks.filter((x) => x === "latest").length;
    expect(snapshots, "one fresh snapshot per attempt, three attempts at most").to.be.within(1, 3);
  });

  it("a transient failure is retried against a fresh snapshot and then succeeds with that snapshot's data only", async () => {
    const c = fresh();
    let failed = false;
    c.onRead = (n) => { if (n === 3 && !failed) { failed = true; c.head = 101n; throw new Error("rpc: timeout"); } };
    const s = await loadState(c.read, 1n);
    expect(s.chainBlock).to.equal(101n);
    expect(s.tiers).to.deep.equal([1, 0]);
    expect(s.program.activatedCount).to.equal(1);
  });

  it("a block whose hash changes during retrieval is discarded, never returned", async () => {
    const c = fresh(); c.reorgAfterFirstRead = true;
    let err: unknown;
    try { await loadState(c.read, 1n, { attempts: 2 }); } catch (e) { err = e; }
    expect(err).to.be.instanceOf(SnapshotInconsistent);
    expect(String((err as Error).message)).to.match(/changed from/);
  });

  it("a node that cannot be asked a second time still yields a snapshot, honestly marked as not re-checked", async () => {
    const c = fresh();
    const read = c.read;
    const real = read.publicClient.getBlock.bind(read.publicClient);
    let calls = 0;
    (read.publicClient as any).getBlock = async (a: any) => { if (++calls > 1) throw new Error("rpc: down"); return real(a); };
    const s = await loadState(read, 1n);
    expect(s.snapshot.hashRechecked).to.equal(false);
  });

  it("an unknown programme is a fact, not a fault: it is thrown at once, not retried", async () => {
    const c = fresh();
    c.onRead = () => { throw new Error('The contract function "getProgram" reverted with: UnknownProgram'); };
    let err: unknown;
    try { await loadState(c.read, 99n); } catch (e) { err = e; }
    expect(String(err)).to.match(/UnknownProgram/);
    expect(c.reads.length, "one read, no retries").to.be.lessThan(3);
  });

  it("a cache cannot carry a later block into an earlier snapshot, nor a roster or invoice between chains or contracts", async () => {
    const c = fresh(); c.head = 101n;
    const later = await loadState(c.read, 1n);           // caches invoice 2 (paid at S+130)
    expect(later.essential.get(2n)?.paid).to.equal(true);
    c.reads.length = 0;
    const earlier = await loadState(c.read, 1n, { blockNumber: 100n });
    expect(earlier.merchants[0].activated).to.equal(false);
    expect(earlier.essential.has(2n), "invoice 2 was paid after block 100").to.equal(false);
    // the same invoice 1 (paid at S) may be reused by the later snapshot, and is then not read again
    c.reads.length = 0;
    await loadState(c.read, 1n, { blockNumber: 101n });
    expect(c.reads.filter((r) => r.fn === "getInvoice").length).to.equal(0);
    // a different chain id is a different cache
    const other = fresh(); other.chainId = 1; other.head = 101n;
    await loadState(other.read, 1n);
    expect(other.reads.filter((r) => r.fn === "getInvoice").length).to.be.greaterThan(0);
  });
});

describe("web/lib/refresh: stale, overlapping and abandoned reads", () => {
  const defer = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };

  it("an answer for programme A that arrives after the visitor moved to B is not current", async () => {
    const gate = new RefreshGate();
    gate.reset("c:A");
    const slow = defer<string>(); const shown: string[] = [];
    const a = gate.run(async (t) => { const v = await slow.promise; if (gate.isCurrent(t)) shown.push(v); });
    gate.reset("c:B");                                     // navigation
    const b = gate.run(async (t) => { if (gate.isCurrent(t)) shown.push("B"); });
    await b; slow.resolve("A (slow)"); await a;
    expect(shown).to.deep.equal(["B"]);
  });

  it("overlapping refreshes of the same programme join the one in flight instead of starting another", async () => {
    const gate = new RefreshGate(); gate.reset("c:1");
    let started = 0; const d = defer<void>();
    const task = async () => { started++; await d.promise; };
    const p1 = gate.run(task), p2 = gate.run(task), p3 = gate.run(task);
    expect(started).to.equal(1);
    d.resolve(); await Promise.all([p1, p2, p3]);
    await gate.run(task);
    expect(started, "a new refresh may start once the last has finished").to.equal(2);
  });

  it("a different chain or contract is a different identity: its answers are not current for the old one", () => {
    const gate = new RefreshGate();
    gate.reset("0xAAA:1");
    const t = gate.issue();
    gate.reset("0xBBB:1");
    expect(gate.isCurrent(t)).to.equal(false);
    expect(gate.isCurrent(gate.issue())).to.equal(true);
  });

  it("closing (unmount) makes everything in flight stale, and a failure after that is ignored", async () => {
    const gate = new RefreshGate(); gate.reset("c:1");
    const d = defer<void>(); let applied = false;
    const p = gate.run(async (t) => { await d.promise; if (gate.isCurrent(t)) applied = true; });
    gate.close();
    d.resolve(); await p;
    expect(applied).to.equal(false);
  });

  it("a refresh that fails does not poison the next one", async () => {
    const gate = new RefreshGate(); gate.reset("c:1");
    await gate.run(async () => { throw new Error("rpc"); }).catch(() => undefined);
    let ran = false;
    await gate.run(async () => { ran = true; });
    expect(ran).to.equal(true);
  });
});
