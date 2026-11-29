/**
 * Finding programmes and the wallet's part in them (web/lib/discovery.ts): status at the boundaries, what is still outstanding,
 * the roles a wallet holds, bounded paging and reading, search, and the cache, against a real contract on the in-process chain.
 */
import { expect } from "chai";
import { ethers, network } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { createPublicClient, createWalletClient, custom, defineChain, type Address, type PublicClient } from "viem";
import { Footfall as FootfallClient } from "../helper";
import {
  DISCOVERY, clearDiscoveryCache, isSettled, loadRoster, loadSummary, matches, outstanding, pageIds, pooled, rolesOf, statusOf,
  type ProgrammeSummary,
} from "../web/lib/discovery";
import type { Footfall, MockERC20 } from "../typechain-types";

const U = (n: number) => BigInt(Math.round(n * 1_000_000));
const DAY = 86_400;
const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const local = defineChain({ id: 31337, name: "Hardhat", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } });

/** A summary with only what each function under test looks at. */
const summary = (over: Partial<ProgrammeSummary> = {}): ProgrammeSummary => ({
  id: 7n, funder: A(0xf1), beneficiary: A(0xb1), start: 1000, end: 2000, minGap: 60, minAmount: 1n, rosterSize: 3, activatedCount: 0, invoiceCount: 0n,
  threshold1: 2, amount1: 20n, threshold2: 3, amount2: 30n, deposited: 50n, earned: 0n, locked: 50n, claimed: 0n, refunded: 0n,
  tiers: [0, 0], policyHash: `0x${"ab".repeat(32)}`, ...over,
});

describe("web/lib/discovery: where a programme is in its window", () => {
  it("is upcoming before the start, active from the start second, concluded from the end second", () => {
    const s = summary({ start: 1000, end: 2000 });
    expect(statusOf(s, 999)).to.equal("upcoming");
    expect(statusOf(s, 1000)).to.equal("active");     // the start is inclusive
    expect(statusOf(s, 1999)).to.equal("active");
    expect(statusOf(s, 2000)).to.equal("concluded");  // the end is exclusive, as in the contract
    expect(statusOf(s, 9_999_999)).to.equal("concluded");
  });

  it("calls a programme settled only when it has ended and both tiers are claimed or refunded", () => {
    const ended = { end: 2000 };
    expect(isSettled({ ...ended, tiers: [2, 3] }, 2000)).to.equal(true);
    expect(isSettled({ ...ended, tiers: [3, 3] }, 2000)).to.equal(true);
    expect(isSettled({ ...ended, tiers: [2, 2] }, 5000)).to.equal(true);
    expect(isSettled({ ...ended, tiers: [2, 3] }, 1999)).to.equal(false);  // not over yet
    expect(isSettled({ ...ended, tiers: [1, 3] }, 5000)).to.equal(false);  // earned, not yet claimed
    expect(isSettled({ ...ended, tiers: [2, 0] }, 5000)).to.equal(false);  // unmet, refund still open
  });
});

describe("web/lib/discovery: what can still be done", () => {
  it("offers a claim for an earned tier at any time, with that tier's amount", () => {
    const o = outstanding(summary({ tiers: [1, 0] }), 1500);
    expect(o.claimable).to.deep.equal([{ tier: 1, amount: 20n }]);
    expect(o.refundable).to.deep.equal([]);         // a tier that is merely unmet cannot be refunded before the end
  });

  it("offers a refund for an unmet tier only once the programme has ended", () => {
    expect(outstanding(summary({ tiers: [0, 0] }), 1999).refundable).to.deep.equal([]);
    expect(outstanding(summary({ tiers: [0, 0] }), 2000).refundable).to.deep.equal([{ tier: 1, amount: 20n }, { tier: 2, amount: 30n }]);
  });

  it("offers both at once when one tier was earned and one was not", () => {
    const o = outstanding(summary({ tiers: [1, 0] }), 2500);
    expect(o.claimable).to.deep.equal([{ tier: 1, amount: 20n }]);
    expect(o.refundable).to.deep.equal([{ tier: 2, amount: 30n }]);
  });

  it("offers nothing for a tier that was already claimed or refunded", () => {
    const o = outstanding(summary({ tiers: [2, 3] }), 9000);
    expect(o).to.deep.equal({ claimable: [], refundable: [] });
  });
});

describe("web/lib/discovery: the roles a wallet holds", () => {
  const roster = [A(0xa1), A(0xa2), A(0xa3)];
  const s = summary();

  it("recognises the funder and the builder, in any letter case", () => {
    expect(rolesOf(s, A(0xf1))).to.deep.equal(["funder"]);
    expect(rolesOf(s, A(0xb1))).to.deep.equal(["beneficiary"]);
    expect(rolesOf(s, A(0xf1).toUpperCase().replace("0X", "0x"))).to.deep.equal(["funder"]);
  });

  it("knows a merchant only from the roster, and says nothing about merchants when the roster was not read", () => {
    expect(rolesOf(s, A(0xa2), roster)).to.deep.equal(["merchant"]);
    expect(rolesOf(s, A(0xa2))).to.deep.equal([]);                 // no roster: unknown, never guessed
    expect(rolesOf(s, A(0xa2), [])).to.deep.equal([]);
  });

  it("gives an unrelated wallet, and no wallet at all, no role", () => {
    expect(rolesOf(s, A(0xee), roster)).to.deep.equal([]);
    expect(rolesOf(s, undefined, roster)).to.deep.equal([]);
    expect(rolesOf(s, "", roster)).to.deep.equal([]);
  });

  it("reports every role a wallet holds (the function does not assume the contract's exclusions)", () => {
    expect(rolesOf(summary({ funder: A(0xa1) }), A(0xa1), roster)).to.deep.equal(["funder", "merchant"]);
  });
});

describe("web/lib/discovery: reading at most N things at a time", () => {
  it("never has more than the limit in flight, and returns the results in the order of the items", async () => {
    let inFlight = 0, peak = 0;
    const out = await pooled([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (n) => {
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 10;
    });
    expect(peak).to.be.at.most(3);
    expect(peak).to.be.greaterThan(1);
    expect(out).to.deep.equal([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  });

  it("turns one failed read into a hole, not into a failure of the others", async () => {
    const out = await pooled(["a", "b", "c"], 2, async (x) => { if (x === "b") throw new Error("node hiccup"); return x.toUpperCase(); });
    expect(out).to.deep.equal(["A", undefined, "C"]);
  });

  it("handles no items, and a limit above the number of items", async () => {
    expect(await pooled([], 6, async () => 1)).to.deep.equal([]);
    expect(await pooled([1, 2], 50, async (n) => n)).to.deep.equal([1, 2]);
  });
});

describe("web/lib/discovery: pages of programmes, newest first, bounded", () => {
  it("reads nothing when there are no programmes, and says it is done", () => {
    expect(pageIds(0, 0)).to.deep.include({ done: true });
    expect(pageIds(0, 0).ids).to.deep.equal([]);
  });

  it("lists a small contract in one page and says it is done", () => {
    const p = pageIds(5, 0);
    expect(p.ids).to.deep.equal([5n, 4n, 3n, 2n, 1n]);
    expect(p.done).to.equal(true);
  });

  it("pages down from the newest, a page size at a time, and finishes at id 1", () => {
    expect(pageIds(50, 0).ids.map(Number)).to.deep.equal(Array.from({ length: 20 }, (_, i) => 50 - i));
    const second = pageIds(50, 20);
    expect(second.ids[0]).to.equal(30n);
    expect(second.ids.length).to.equal(20);
    expect(second.done).to.equal(false);
    const third = pageIds(50, 40);
    expect(third.ids.map(Number)).to.deep.equal([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(third.done).to.equal(true);
  });

  it("never reaches below the scan limit, however many programmes exist, and says where the floor is", () => {
    const first = pageIds(500, 0);
    expect(first.floor).to.equal(500 - DISCOVERY.maxScan + 1);
    expect(first.done).to.equal(false);
    const last = pageIds(500, 180);                  // 20 left before the floor of 301
    expect(last.ids.length).to.equal(20);
    expect(last.ids[last.ids.length - 1]).to.equal(301n);
    expect(last.done).to.equal(true);
    expect(pageIds(500, 200).ids).to.deep.equal([]);  // beyond the limit: nothing more is read
    expect(pageIds(500, 200).done).to.equal(true);
  });

  it("never returns more than a page, never an id below 1, and never repeats an id across pages", () => {
    const seen = new Set<string>();
    let loaded = 0;
    for (let guard = 0; guard < 100; guard++) {
      const p = pageIds(137, loaded);
      expect(p.ids.length).to.be.at.most(DISCOVERY.pageSize);
      for (const id of p.ids) { expect(id >= 1n).to.equal(true); expect(seen.has(id.toString())).to.equal(false); seen.add(id.toString()); }
      loaded += p.ids.length;
      if (p.done) break;
    }
    expect(seen.size).to.equal(137);
  });

  it("honours a custom page size and limit", () => {
    expect(pageIds(100, 0, 5, 12).ids.map(Number)).to.deep.equal([100, 99, 98, 97, 96]);
    expect(pageIds(100, 10, 5, 12).ids.map(Number)).to.deep.equal([90, 89]);     // the floor is 89
    expect(pageIds(100, 10, 5, 12).done).to.equal(true);
  });
});

describe("web/lib/discovery: search", () => {
  const s = summary({ id: 12n, funder: "0xAbCdEf0000000000000000000000000000000001", beneficiary: "0x1234560000000000000000000000000000000002" });

  it("matches everything for an empty search", () => {
    expect(matches(s, "")).to.equal(true);
    expect(matches(s, "   ")).to.equal(true);
  });

  it("matches a number against the id: exactly, or as a prefix, and with a leading #", () => {
    expect(matches(s, "12")).to.equal(true);
    expect(matches(s, "1")).to.equal(true);        // prefix
    expect(matches(s, "#12")).to.equal(true);
    expect(matches(s, "2")).to.equal(false);       // not a prefix
    expect(matches(s, "120")).to.equal(false);
  });

  it("matches anything else against the funder's and the builder's address, in any letter case", () => {
    expect(matches(s, "0xabcdef")).to.equal(true);
    expect(matches(s, "ABCDEF")).to.equal(true);
    expect(matches(s, "0x123456")).to.equal(true);
    expect(matches(s, "0xdead")).to.equal(false);
  });

  it("does not take a number inside an address for an id search", () => {
    expect(matches(summary({ id: 3n, funder: A(0x777), beneficiary: A(0x888) }), "777")).to.equal(false);   // digits only: treated as an id
  });
});

describe("web/lib/discovery: reading real programmes from a contract", function () {
  this.timeout(120_000);
  let ff: Footfall, token: MockERC20, contract: Address, pub: PublicClient;
  let funder: Address, builder: Address, other: Address, merchants: Address[];
  let reader: FootfallClient;
  let transport: ReturnType<typeof custom>;
  let t0 = 0;

  /** The helper's read client, wrapped so the test can count what a function asks of the chain. */
  const counting = () => {
    const calls: Record<string, number> = {};
    const c = new Proxy(reader, {
      get(target, prop, recv) {
        const v = Reflect.get(target, prop, recv);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => { calls[String(prop)] = (calls[String(prop)] ?? 0) + 1; return (v as (...a: unknown[]) => unknown).apply(target, args); };
      },
    }) as FootfallClient;
    return { client: c, calls };
  };

  before(async () => {
    const s = await ethers.getSigners();
    [funder, builder, other] = s.slice(0, 3).map((x) => x.address as Address);
    merchants = s.slice(3, 6).map((x) => x.address as Address);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    contract = (await ff.getAddress()) as Address;
    await token.mint(funder, U(1000));
    transport = custom({
      request: async ({ method, params }: { method: string; params?: unknown }) => {
        try { return await network.provider.request({ method, params: params as never }); }
        catch (e) {
          const err = e as { message?: string; code?: number; data?: { data?: string } | string };
          const data = typeof err.data === "string" ? err.data : err.data?.data;
          throw Object.assign(new Error(err.message ?? "execution reverted"), { code: data ? 3 : err.code, data });
        }
      },
    });
    pub = createPublicClient({ chain: local, transport }) as PublicClient;
    reader = new FootfallClient(contract, pub);
    const asFunder = new FootfallClient(contract, pub, createWalletClient({ account: funder, chain: local, transport }));
    t0 = await time.latest();
    await asFunder.createProgram({ beneficiary: builder, start: BigInt(t0), end: BigInt(t0 + DAY), minGap: 60n, minAmount: U(1) }, merchants, [{ threshold: 2, amount: U(5) }, { threshold: 3, amount: U(7) }]);
    await asFunder.createProgram({ beneficiary: other, start: BigInt(t0 + 3 * DAY), end: BigInt(t0 + 4 * DAY), minGap: 60n, minAmount: U(2) }, merchants.slice().reverse(), [{ threshold: 1, amount: U(1) }, { threshold: 2, amount: U(2) }]);
    clearDiscoveryCache();
  });

  it("reads a programme's summary exactly as the contract holds it", async () => {
    const now = await time.latest();
    const s = await loadSummary(reader, 1n, now);
    expect(s.id).to.equal(1n);
    expect(s.funder.toLowerCase()).to.equal(funder.toLowerCase());
    expect(s.beneficiary.toLowerCase()).to.equal(builder.toLowerCase());
    expect(s.start).to.equal(t0);
    expect(s.end).to.equal(t0 + DAY);
    expect(s.minGap).to.equal(60);
    expect(s.minAmount).to.equal(U(1));
    expect(s.rosterSize).to.equal(3);
    expect(s.activatedCount).to.equal(0);
    expect([s.threshold1, s.amount1, s.threshold2, s.amount2]).to.deep.equal([2, U(5), 3, U(7)]);
    expect([s.deposited, s.earned, s.locked, s.claimed, s.refunded]).to.deep.equal([U(12), 0n, U(12), 0n, 0n]);
    expect(s.tiers).to.deep.equal([0, 0]);
    expect(s.policyHash).to.equal((await reader.getProgram(1n)).policyHash);
    expect(statusOf(s, now)).to.equal("active");
  });

  it("tells an upcoming programme from an active one, using the chain's time", async () => {
    const now = await time.latest();
    expect(statusOf(await loadSummary(reader, 2n, now), now)).to.equal("upcoming");
  });

  it("classifies a wallet's roles across real programmes, merchants from the roster", async () => {
    const now = await time.latest();
    const s1 = await loadSummary(reader, 1n, now), s2 = await loadSummary(reader, 2n, now);
    const r1 = await loadRoster(reader, 1n), r2 = await loadRoster(reader, 2n);
    expect(r1.map((a) => a.toLowerCase())).to.deep.equal(merchants.map((a) => a.toLowerCase()));
    expect(r2.map((a) => a.toLowerCase())).to.deep.equal(merchants.slice().reverse().map((a) => a.toLowerCase()));  // the order the funder fixed
    expect(rolesOf(s1, funder, r1)).to.deep.equal(["funder"]);
    expect(rolesOf(s1, builder, r1)).to.deep.equal(["beneficiary"]);
    expect(rolesOf(s2, builder, r2)).to.deep.equal([]);                       // the builder of #1 has no part in #2
    expect(rolesOf(s2, other, r2)).to.deep.equal(["beneficiary"]);
    for (const m of merchants) { expect(rolesOf(s1, m, r1)).to.deep.equal(["merchant"]); expect(rolesOf(s2, m, r2)).to.deep.equal(["merchant"]); }
    expect(rolesOf(s1, other, r1)).to.deep.equal([]);                         // an unrelated wallet
  });

  it("reads a live programme again after thirty seconds, and a repeat inside that window from the cache", async () => {
    clearDiscoveryCache();
    const now = await time.latest();
    const { client, calls } = counting();
    await loadSummary(client, 1n, now);
    expect(calls.getProgram).to.equal(1);
    await loadSummary(client, 1n, now);
    expect(calls.getProgram).to.equal(1);                                    // inside the window: no new read
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + DISCOVERY.liveTtlMs + 1_000;
      await loadSummary(client, 1n, now);
      expect(calls.getProgram).to.equal(2);                                  // the live programme was read again
    } finally { Date.now = realNow; }
  });

  it("reads a roster once, however often it is asked for, and tries again after a failed read", async () => {
    clearDiscoveryCache();
    const { client, calls } = counting();
    await Promise.all([loadRoster(client, 1n), loadRoster(client, 1n), loadRoster(client, 1n)]);
    await loadRoster(client, 1n);
    expect(calls.getRoster).to.equal(1);
    const failing = { address: contract, getRoster: async () => { throw new Error("rpc down"); } } as unknown as FootfallClient;
    let threw = false;
    try { await loadRoster(failing, 2n); } catch { threw = true; }
    expect(threw).to.equal(true);
    expect((await loadRoster(client, 2n)).length).to.equal(3);               // the failure was not cached
  });

  it("caches a settled programme for good, because nothing about it can change", async () => {
    clearDiscoveryCache();
    const asFunder = new FootfallClient(contract, pub, createWalletClient({ account: funder, chain: local, transport }));
    await time.increaseTo(t0 + 5 * DAY);                                     // both windows are over; no tier was earned
    await asFunder.refund(1n, 1); await asFunder.refund(1n, 2);
    const now = await time.latest();
    const { client, calls } = counting();
    const settled = await loadSummary(client, 1n, now);
    expect(settled.tiers).to.deep.equal([3, 3]);
    expect(isSettled(settled, now)).to.equal(true);
    expect(outstanding(settled, now)).to.deep.equal({ claimable: [], refundable: [] });
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 24 * 60 * 60 * 1000;                       // a day later on this device
      await loadSummary(client, 1n, now);
    } finally { Date.now = realNow; }
    expect(calls.getProgram).to.equal(1);                                    // never read again
    const open = await loadSummary(client, 2n, now);                         // programme 2 ended too, but its refunds are still open
    expect(isSettled(open, now)).to.equal(false);
    expect(outstanding(open, now).refundable.length).to.equal(2);
  });
});
