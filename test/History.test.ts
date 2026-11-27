/**
 * The web app's data layer (web/lib/data.ts, web/lib/history.ts) against a real contract on the in-process chain.
 *
 * What this proves:
 *  - reading a programme costs a fixed number of RPC calls that does not grow with the number of invoices
 *    (an enrolled merchant creating hundreds of invoices cannot slow the dashboard down);
 *  - event history comes from an explorer-style index when there is one (paging past its result cap, refreshing
 *    incrementally), falls back to a bounded number of RPC windows when there is not, and says when it is partial;
 *  - a merchant's invoice ids come from an indexed query on that merchant, not from the programme-wide list;
 *  - the transaction that paid an invoice is found with a handful of block reads, not a scan.
 *
 * The explorer is a small HTTP server in this file that behaves like Blockscout's `module=logs&action=getLogs`
 * (ascending, capped, ignores paging parameters, topic filters, "No logs found" for empty results). The real
 * explorer is exercised separately by scripts/verify-mainnet-ui.js.
 */
import { expect } from "chai";
import http from "node:http";
import { ethers, network } from "hardhat";
import { mine, time } from "@nomicfoundation/hardhat-network-helpers";
import { createPublicClient, custom, toHex, type PublicClient } from "viem";
import { Footfall as FootfallClient } from "../helper";
import type { Footfall, MockERC20 } from "../typechain-types";

type Mods = { history: typeof import("../web/lib/history"); data: typeof import("../web/lib/data") };

const DAY = 86_400;
const U = (n: number) => BigInt(Math.round(n * 1_000_000));

/** Loads the web modules fresh with the given environment (they read NEXT_PUBLIC_* at import). */
function loadModules(env: Record<string, string | undefined>): Mods {
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  for (const f of ["config", "history", "data"]) delete require.cache[require.resolve(`../web/lib/${f}`)];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return { history: require("../web/lib/history"), data: require("../web/lib/data") };
}

describe("web data layer: bounded reads and event history", function () {
  this.timeout(300_000);

  let ff: Footfall, token: MockERC20;
  let funder: any, builder: any, merchants: any[], customers: any[];
  let deployBlock: number;
  let calls: { method: string; params: unknown[] }[];
  let client: PublicClient;
  let reader: FootfallClient;

  // ------------------------------------------------------------------ chain and client
  async function deploy() {
    [funder, builder, ...customers] = await ethers.getSigners();
    merchants = customers.splice(0, 5);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    deployBlock = (await ethers.provider.getBlockNumber());
    for (const s of [funder, ...customers]) { await token.mint(s.address, U(100_000)); await token.connect(s).approve(await ff.getAddress(), ethers.MaxUint256); }
    calls = [];
    client = createPublicClient({
      transport: custom({
        request: async ({ method, params }: { method: string; params?: unknown }) => {
          calls.push({ method, params: (params as unknown[]) ?? [] });
          if (method === "eth_getLogs") {
            // QIE's public RPC answers an EMPTY list (no error, no clamp) when toBlock is beyond the latest block. Emulate that, so any
            // query that overshoots the head fails these tests instead of silently passing on a node that clamps.
            const filter = (params as { toBlock?: string }[])[0];
            const head = BigInt(await network.provider.request({ method: "eth_blockNumber" }) as string);
            if (filter.toBlock && filter.toBlock !== "latest" && BigInt(filter.toBlock) > head) return [];
          }
          return network.provider.request({ method, params: params as never });
        },
      }),
    }) as PublicClient;
    reader = new FootfallClient((await ff.getAddress()) as `0x${string}`, client);
  }
  const count = (m: string) => calls.filter((c) => c.method === m).length;

  async function createProgram(opts: { gap?: number; days?: number } = {}) {
    const now = await time.latest();
    await ff.connect(funder).createProgram(
      { beneficiary: builder.address, start: now, end: now + (opts.days ?? 30) * DAY, minGap: opts.gap ?? DAY, minAmount: U(1) },
      merchants.map((m) => m.address), [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }],
    );
    return await ff.programCount();
  }
  const invoice = async (id: bigint, who: any, amount = U(2)) => { await ff.connect(who).createInvoice(id, amount, ethers.ZeroHash); return (await ff.getProgram(id)).invoiceCount; };
  const pay = async (id: bigint, inv: bigint, who: any) => { const tx = await ff.connect(who).payInvoice(id, inv); return (await tx.wait())!; };
  async function activate(id: bigint, m: any, payer: any) {
    await pay(id, await invoice(id, m), payer);
    await time.increase(DAY);
    return pay(id, await invoice(id, m), payer);
  }

  // ------------------------------------------------------------------ an explorer that behaves like Blockscout's logs API
  type Explorer = { url: string; requests: URLSearchParams[]; close: () => Promise<void>; failing: boolean };
  async function startExplorer(cap: number): Promise<Explorer> {
    const requests: URLSearchParams[] = [];
    const stamps = new Map<string, string>();
    const self: Explorer = { url: "", requests, failing: false, close: async () => undefined };
    const server = http.createServer(async (req, res) => {
      res.setHeader("access-control-allow-origin", "*");
      res.setHeader("content-type", "application/json");
      const q = new URL(req.url ?? "", "http://x").searchParams;
      requests.push(q);
      if (self.failing) { res.statusCode = 503; res.end("{}"); return; }
      // eth_getLogs treats a filter longer than a log's topic list as a non-match, an indexed service does not: trim trailing wildcards.
      const topics: (string | null)[] = [0, 1, 2, 3].map((i) => q.get(`topic${i}`) ?? null);
      while (topics.length && topics[topics.length - 1] === null) topics.pop();
      const logs = (await network.provider.request({
        method: "eth_getLogs",
        params: [{ address: q.get("address"), fromBlock: toHex(BigInt(q.get("fromBlock") ?? "0")), toBlock: "latest", topics }],
      })) as any[];
      const out = [];
      for (const l of logs.slice(0, cap)) { // oldest first, capped; page/offset are ignored, like the real service
        if (!stamps.has(l.blockNumber)) stamps.set(l.blockNumber, (await network.provider.request({ method: "eth_getBlockByNumber", params: [l.blockNumber, false] }) as any).timestamp);
        out.push({ address: l.address, blockNumber: l.blockNumber, data: l.data, logIndex: l.logIndex, timeStamp: stamps.get(l.blockNumber), topics: [...l.topics, ...Array(4 - l.topics.length).fill(null)], transactionHash: l.transactionHash });
      }
      res.end(JSON.stringify(out.length ? { status: "1", message: "OK", result: out } : { status: "0", message: "No logs found", result: [] }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    self.url = `http://127.0.0.1:${(server.address() as any).port}/api`;
    self.close = () => new Promise<void>((r) => server.close(() => r()));
    return self;
  }

  const baseEnv = () => ({
    NEXT_PUBLIC_CHAIN_ID: "31337", NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK: String(deployBlock),
    NEXT_PUBLIC_EXPLORER_API_URL: undefined, NEXT_PUBLIC_EXPLORER_RESULT_CAP: undefined, NEXT_PUBLIC_EXPLORER_MAX_PAGES: undefined,
  });

  beforeEach(deploy);

  // ------------------------------------------------------------------ reads do not grow with invoices
  describe("reading a programme from contract state", () => {
    it("costs the same number of RPC calls with 2 invoices as with 300, because unpaid invoices are never read", async () => {
      const small = await createProgram();
      await invoice(small, merchants[0]);
      await invoice(small, merchants[1]);
      const big = await createProgram();
      await activate(big, merchants[2], customers[0]); // gives two essential invoices
      for (let i = 0; i < 300; i++) await invoice(big, merchants[0], U(1)); // spam from one enrolled merchant
      expect((await ff.getProgram(big)).invoiceCount).to.equal(302n);

      const { data } = loadModules(baseEnv());
      calls = [];
      await data.loadState(reader, small);
      const forSmall = calls.length;
      calls = [];
      const s = await data.loadState(reader, big);
      const forBig = calls.length;
      expect(s.program.invoiceCount).to.equal(302n);
      // 6 fixed reads + 5 roster reads (+ the roster again, uncached the first time) + 2 invoices for the activated wallet
      console.log(`      measured: ${forSmall} RPC calls with 2 invoices, ${forBig} with 302 invoices`);
      expect(forBig, "reads for a programme with 302 invoices").to.be.lte(forSmall + 3);
      expect(forBig).to.be.lte(16);
      expect(s.essential.size).to.equal(2);
      expect(count("eth_getLogs"), "loading state needs no log query").to.equal(0);
    });

    it("a second read of the same programme skips the roster and paid invoices it already holds", async () => {
      const id = await createProgram();
      await activate(id, merchants[0], customers[0]);
      const { data } = loadModules(baseEnv());
      calls = [];
      await data.loadState(reader, id);
      const first = calls.length;
      calls = [];
      await data.loadState(reader, id);
      expect(calls.length).to.be.lt(first); // roster (1 call) and the two paid invoices (2 calls) are cached
      expect(first - calls.length).to.equal(3);
    });
  });

  // ------------------------------------------------------------------ how payments are drawn
  describe("marks on a wallet's row", () => {
    it("draws first and activating payments from state and at most 8 extras from history, and counts the rest", async () => {
      const id = await createProgram();
      await activate(id, merchants[0], customers[0]);
      for (let i = 0; i < 12; i++) await pay(id, await invoice(id, merchants[0]), customers[1]); // 12 extra payments
      const { data, history } = loadModules(baseEnv());
      const state = await data.loadState(reader, id);
      const h = await history.loadHistory(reader, id);
      const view = data.buildView(state, h);
      const row = view.timelines.find((t) => t.address.toLowerCase() === merchants[0].address.toLowerCase())!;
      expect(row.paidCount).to.equal(14);
      expect(row.extraCount).to.equal(12);
      expect(row.marks.filter((m) => m.role === "extra")).to.have.length(8);
      expect(row.hiddenExtras).to.equal(4);
      expect(row.marks.filter((m) => m.role !== "extra").map((m) => m.role)).to.deep.equal(["first", "activation"]);
      expect(row.marks.every((m) => m.tx), "every drawn payment links to its transaction").to.equal(true);
      // without history the row still shows both qualifying payments and counts the others
      const noHistory = data.buildView(state, undefined).timelines.find((t) => t.address.toLowerCase() === merchants[0].address.toLowerCase())!;
      expect(noHistory.marks.map((m) => m.role)).to.deep.equal(["first", "activation"]);
      expect(noHistory.extraCount).to.equal(12);
      expect(noHistory.hiddenExtras).to.equal(12);
    });
  });

  // ------------------------------------------------------------------ explorer-first history
  describe("history from an explorer index", () => {
    let ex: Explorer;
    afterEach(async () => { await ex?.close(); });

    it("returns payments, activations, tiers, claims and refunds with explorer timestamps, and never asks for InvoiceCreated", async () => {
      const id = await createProgram();
      await activate(id, merchants[0], customers[0]);
      await activate(id, merchants[1], customers[0]); // tier 1 earned
      for (let i = 0; i < 40; i++) await invoice(id, merchants[2], U(1)); // spam of unpaid invoices
      await ff.claim(id, 1);
      ex = await startExplorer(1000);
      const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url });
      calls = [];
      const h = await history.loadHistory(reader, id);
      expect(h.source).to.equal("explorer");
      expect(h.complete).to.equal(true);
      const names = h.events.map((e) => e.name);
      expect(names.filter((n) => n === "ProgramCreated")).to.have.length(1);
      expect(names.filter((n) => n === "InvoicePaid")).to.have.length(4);
      expect(names.filter((n) => n === "MerchantActivated")).to.have.length(2);
      expect(names.filter((n) => n === "TierEarned")).to.have.length(1);
      expect(names.filter((n) => n === "Claimed")).to.have.length(1);
      expect(names).to.not.include("InvoiceCreated");
      expect(h.events.every((e) => typeof e.time === "number" && e.time > 0), "explorer supplies block timestamps").to.equal(true);
      expect(count("eth_getLogs"), "no RPC log scan when the explorer answers").to.equal(0);
      expect(count("eth_getBlockByNumber"), "no block lookups when the explorer supplies timestamps").to.equal(0);
      const invoiceCreated = ethers.id("InvoiceCreated(uint256,uint64,address,uint256,bytes32)");
      expect(ex.requests.some((q) => q.get("topic0") === invoiceCreated)).to.equal(false);
      expect(ex.requests.every((q) => q.get("topic1") === "0x" + id.toString(16).padStart(64, "0")), "every query is scoped to the programme by its indexed id").to.equal(true);
      // ascending and unique
      const keys = h.events.map((e) => `${e.tx}:${e.logIndex}`);
      expect(new Set(keys).size).to.equal(keys.length);
      expect(h.events.map((e) => Number(e.block))).to.deep.equal([...h.events.map((e) => Number(e.block))].sort((a, b) => a - b));
    });

    it("walks past the explorer's result cap by block and loses nothing", async () => {
      const id = await createProgram();
      for (let m = 0; m < 3; m++) for (let i = 0; i < 6; i++) await pay(id, await invoice(id, merchants[m]), customers[0]); // 18 InvoicePaid
      ex = await startExplorer(5); // a service that returns at most 5 logs per answer
      const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url, NEXT_PUBLIC_EXPLORER_RESULT_CAP: "5", NEXT_PUBLIC_EXPLORER_MAX_PAGES: "10" });
      const h = await history.loadHistory(reader, id);
      expect(h.events.filter((e) => e.name === "InvoicePaid")).to.have.length(18);
      expect(h.complete).to.equal(true);
      expect(ex.requests.length, "several pages were needed").to.be.gt(4);
    });

    it("says the list is incomplete when the cap is still hit after the allowed number of pages", async () => {
      const id = await createProgram();
      for (let m = 0; m < 3; m++) for (let i = 0; i < 6; i++) await pay(id, await invoice(id, merchants[m]), customers[0]);
      ex = await startExplorer(5);
      const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url, NEXT_PUBLIC_EXPLORER_RESULT_CAP: "5", NEXT_PUBLIC_EXPLORER_MAX_PAGES: "2" });
      const h = await history.loadHistory(reader, id);
      expect(h.complete).to.equal(false);
      expect(h.note).to.match(/incomplete/);
      expect(h.events.filter((e) => e.name === "InvoicePaid").length).to.be.lt(18);
    });

    it("refreshes incrementally: re-reads a short overlap, skips the creation event, and merges without duplicates", async () => {
      const id = await createProgram();
      await pay(id, await invoice(id, merchants[0]), customers[0]);
      ex = await startExplorer(1000);
      const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url });
      const first = await history.loadHistory(reader, id);
      await time.increase(60);
      await pay(id, await invoice(id, merchants[1]), customers[1]);
      ex.requests.length = 0;
      const next = await history.loadHistory(reader, id, first);
      expect(next.events.filter((e) => e.name === "InvoicePaid")).to.have.length(2);
      expect(new Set(next.events.map((e) => `${e.tx}:${e.logIndex}`)).size).to.equal(next.events.length);
      expect(ex.requests.some((q) => q.get("topic0") === ethers.id("ProgramCreated(uint256,bytes32)")), "creation event is not asked for again").to.equal(false);
      const asked = Math.min(...ex.requests.map((q) => Number(q.get("fromBlock"))));
      expect(asked).to.be.gte(Number(first.scannedTo - history.LIMITS.overlap));
    });

    it("reports a lagging index: fewer payments listed than the contract counted", async () => {
      const id = await createProgram();
      await pay(id, await invoice(id, merchants[0]), customers[0]);
      ex = await startExplorer(1000);
      const { history, data } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url });
      const h = await history.loadHistory(reader, id);
      const state = await data.loadState(reader, id);
      expect(history.historyLags(h, data.paidTotal(state), state.program.activatedCount)).to.equal(false);
      await time.increase(5);
      await pay(id, await invoice(id, merchants[1]), customers[1]); // the stale list has not seen this payment
      const later = await data.loadState(reader, id);
      expect(history.historyLags(h, data.paidTotal(later), later.program.activatedCount)).to.equal(true);
      expect(history.historyLags(undefined, 0, 0)).to.equal(true);
    });
  });

  // ------------------------------------------------------------------ RPC fallback
  describe("history without an explorer", () => {
    it("falls back to RPC logs when the explorer errors, with the same events", async () => {
      const id = await createProgram();
      await activate(id, merchants[0], customers[0]);
      const ex = await startExplorer(1000);
      try {
        const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url });
        const viaExplorer = await history.loadHistory(reader, id);
        ex.failing = true;
        calls = [];
        const viaRpc = await history.loadHistory(reader, id);
        expect(viaExplorer.source).to.equal("explorer");
        expect(viaRpc.source).to.equal("rpc");
        expect(viaRpc.events.map((e) => `${e.name}:${e.tx}`)).to.deep.equal(viaExplorer.events.map((e) => `${e.name}:${e.tx}`));
        expect(viaRpc.events.every((e) => typeof e.time === "number")).to.equal(true);
        expect(count("eth_getLogs")).to.equal(1); // one window covers a young chain
      } finally { await ex.close(); }
    });

    it("reads at most 4 windows of 10,000 blocks on first load, and labels an older programme's list as partial", async () => {
      const id = await createProgram();
      await activate(id, merchants[0], customers[0]);
      await mine(45_000, { interval: 1 }); // the programme's events are now older than the 4 newest windows
      await time.increase(60);
      await pay(id, await invoice(id, merchants[1]), customers[0]);
      const { history } = loadModules(baseEnv());
      calls = [];
      const h = await history.loadHistory(reader, id);
      expect(count("eth_getLogs"), "bounded however old the programme is").to.equal(4);
      expect(h.complete).to.equal(false);
      expect(h.note).to.match(/most recent part of the chain/);
      expect(h.events.filter((e) => e.name === "InvoicePaid")).to.have.length(1);
    });

    it("catches up incrementally from the last block it has covered", async () => {
      const id = await createProgram();
      await pay(id, await invoice(id, merchants[0]), customers[0]);
      const { history } = loadModules(baseEnv());
      const first = await history.loadHistory(reader, id);
      await pay(id, await invoice(id, merchants[1]), customers[1]);
      calls = [];
      const next = await history.loadHistory(reader, id, first);
      expect(count("eth_getLogs")).to.equal(1);
      expect(next.events.filter((e) => e.name === "InvoicePaid")).to.have.length(2);
      expect(next.complete).to.equal(true);
    });
  });

  // ------------------------------------------------------------------ merchant invoices
  describe("a merchant's own invoices", () => {
    it("are found by indexed merchant, newest 25, without touching other merchants' invoices (explorer and RPC)", async () => {
      const id = await createProgram();
      for (let i = 0; i < 60; i++) await invoice(id, merchants[0], U(1)); // a spammer
      const mine = [await invoice(id, merchants[1]), await invoice(id, merchants[1]), await invoice(id, merchants[1])];
      const ex = await startExplorer(1000);
      try {
        for (const withExplorer of [true, false]) {
          const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: withExplorer ? ex.url : undefined });
          const other = await history.loadMerchantInvoiceIds(reader, id, merchants[1].address);
          expect(other.ids, withExplorer ? "explorer" : "rpc").to.deep.equal(mine);
          expect(other.total).to.equal(3);
          const spammer = await history.loadMerchantInvoiceIds(reader, id, merchants[0].address);
          expect(spammer.total).to.equal(60);
          expect(spammer.ids).to.have.length(history.LIMITS.merchantInvoices);
          expect(spammer.ids[spammer.ids.length - 1]).to.equal(60n);
        }
        expect(ex.requests.every((q) => q.get("topic3") !== null && q.get("topic1") !== null)).to.equal(true);
      } finally { await ex.close(); }
    });
  });

  // ------------------------------------------------------------------ the integration helper's own log reader
  describe("the integration helper's log reader (helper/index.ts)", () => {
    it("asks the node for one programme by its indexed id and returns only that programme's events, parsed", async () => {
      const first = await createProgram();
      const second = await createProgram();
      await pay(first, await invoice(first, merchants[0]), customers[0]);
      await pay(second, await invoice(second, merchants[1]), customers[0]);
      await pay(second, await invoice(second, merchants[2]), customers[1]);
      calls = [];
      const logs = await reader.getProgramLogs(second, BigInt(deployBlock));
      expect(logs.every((l) => (l.args as { programId?: bigint }).programId === second)).to.equal(true);
      const names = logs.map((l) => l.eventName);
      expect(names.filter((n) => n === "ProgramCreated")).to.have.length(1);
      expect(names.filter((n) => n === "InvoiceCreated")).to.have.length(2);
      expect(names.filter((n) => n === "InvoicePaid")).to.have.length(2);
      expect(logs.every((l) => typeof l.blockNumber === "bigint" && typeof l.logIndex === "number" && l.transactionHash)).to.equal(true);
      const filters = calls.filter((c) => c.method === "eth_getLogs").map((c) => (c.params[0] as { topics: (string | null)[] }).topics);
      expect(filters.length).to.be.gte(1);
      expect(filters.every((t) => t[0] === null && t[1] === "0x" + second.toString(16).padStart(64, "0"))).to.equal(true);
    });
  });

  // ------------------------------------------------------------------ finding a payment's transaction
  describe("finding the transaction that paid an invoice", () => {
    it("asks the explorer by programme and invoice id", async () => {
      const id = await createProgram();
      const inv = await invoice(id, merchants[0]);
      const receipt = await pay(id, inv, customers[0]);
      const ex = await startExplorer(1000);
      try {
        const { history } = loadModules({ ...baseEnv(), NEXT_PUBLIC_EXPLORER_API_URL: ex.url });
        const paidAt = Number((await ff.getInvoice(id, inv)).paidAt);
        expect(await history.findPaidTx(reader, id, inv, paidAt)).to.equal(receipt.hash);
        expect(ex.requests).to.have.length(1);
      } finally { await ex.close(); }
    });

    it("without an explorer, locates the block from the payment's timestamp in a handful of reads (uniform block times)", async () => {
      const id = await createProgram();
      await mine(20_000, { interval: 4 });
      const inv = await invoice(id, merchants[0]);
      const receipt = await pay(id, inv, customers[0]);
      await mine(20_000, { interval: 4 });
      const { history } = loadModules(baseEnv());
      const paidAt = Number((await ff.getInvoice(id, inv)).paidAt);
      calls = [];
      expect(await history.findPaidTx(reader, id, inv, paidAt)).to.equal(receipt.hash);
      console.log(`      measured: ${count("eth_getBlockByNumber")} block reads to locate a payment among 40,000 blocks (uniform times)`);
      expect(count("eth_getBlockByNumber"), "block reads for the search").to.be.lte(16);
      expect(count("eth_getLogs"), "a three-block log query, not a scan").to.equal(1);
    });

    it("finds a payment that sits in the newest block: the lookup must not ask past the head (QIE's RPC answers nothing then)", async () => {
      const id = await createProgram();
      const inv = await invoice(id, merchants[0]);
      const receipt = await pay(id, inv, customers[0]); // nothing is mined afterwards, so this is the head block
      const { history } = loadModules(baseEnv());
      const paidAt = Number((await ff.getInvoice(id, inv)).paidAt);
      expect(await history.findPaidTx(reader, id, inv, paidAt)).to.equal(receipt.hash);
    });
    it("still finds it when block times are wildly uneven, within a bounded number of reads", async () => {
      const id = await createProgram({ days: 3650 });
      await mine(5_000, { interval: 1 });
      await mine(5_000, { interval: 3_600 }); // very slow blocks
      await mine(5_000, { interval: 1 });
      const inv = await invoice(id, merchants[0]);
      const receipt = await pay(id, inv, customers[0]);
      await mine(15_000, { interval: 2 });
      await mine(5_000, { interval: 7_200 });
      const { history } = loadModules(baseEnv());
      const paidAt = Number((await ff.getInvoice(id, inv)).paidAt);
      calls = [];
      expect(await history.findPaidTx(reader, id, inv, paidAt)).to.equal(receipt.hash);
      console.log(`      measured: ${count("eth_getBlockByNumber")} block reads to locate a payment among 30,000 blocks (uneven times)`);
      expect(count("eth_getBlockByNumber")).to.be.lte(64);
    });

    it("returns nothing for an invoice that was never paid", async () => {
      const id = await createProgram();
      const inv = await invoice(id, merchants[0]);
      await time.increase(10);
      await mine(5);
      const { history } = loadModules(baseEnv());
      expect(await history.findPaidTx(reader, id, inv, await time.latest())).to.equal(undefined);
    });
  });
});
