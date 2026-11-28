/**
 * The whole programme lifecycle, as every participant meets it, against a real contract on the in-process chain, through the same code
 * the web app runs: the helper's write path (simulate, send, wait) for funder, merchants, customers and the account that settles, and the
 * web data layer (loadState, buildView, analyse, nextAction, readSolvency, checkPolicyHash) for a reviewer who has no wallet at all.
 *
 *   funder creates and funds -> a merchant creates an invoice -> a customer pays it (first payment) -> the same merchant is paid again
 *   too early (recorded, does not count) -> the interval passes -> a qualifying repeat payment activates the merchant -> a second merchant
 *   activates and tier 1 is earned -> the programme ends -> the builder's tier is claimed, the unearned tier is refunded -> settled.
 *
 * After every step the reviewer's view is compared with what the contract says. Refusals are checked too, in the words the app shows.
 */
import { expect } from "chai";
import { ethers, network } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { createPublicClient, createWalletClient, custom, defineChain, type Address, type PublicClient } from "viem";
import { Footfall as FootfallClient, explainError } from "../helper";
import type { Footfall, MockERC20 } from "../typechain-types";

const DAY = 86_400;
const U = (n: number) => BigInt(Math.round(n * 1_000_000));
const local = defineChain({ id: 31337, name: "Hardhat", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } });

type Web = {
  data: typeof import("../web/lib/data");
  history: typeof import("../web/lib/history");
  analytics: typeof import("../web/lib/analytics");
  policy: typeof import("../web/lib/policy");
  solvency: typeof import("../web/lib/solvency");
};

function loadWeb(): Web {
  process.env.NEXT_PUBLIC_CHAIN_ID = "31337";
  process.env.NEXT_PUBLIC_EXPLORER_API_URL = ""; // no explorer: history comes from bounded RPC log windows
  for (const f of ["config", "history", "data", "analytics", "policy", "solvency", "format"]) delete require.cache[require.resolve(`../web/lib/${f}`)];
  /* eslint-disable @typescript-eslint/no-require-imports */
  return {
    data: require("../web/lib/data"), history: require("../web/lib/history"), analytics: require("../web/lib/analytics"),
    policy: require("../web/lib/policy"), solvency: require("../web/lib/solvency"),
  };
  /* eslint-enable */
}

describe("lifecycle: every participant, start to finish", function () {
  this.timeout(280_000);
  let web: Web;
  let ff: Footfall, token: MockERC20, contract: Address;
  let funder: Address, builder: Address, outsider: Address, merchants: Address[], customers: Address[];
  let pub: PublicClient;
  let reviewer: FootfallClient;
  const as = new Map<string, FootfallClient>();
  const who = (a: Address) => as.get(a)!;
  let id: bigint;
  let start = 0, end = 0;
  let invoiceOf: Record<string, bigint> = {};

  before(async () => {
    web = loadWeb();
    const s = await ethers.getSigners();
    [funder, builder, outsider] = s.slice(0, 3).map((x) => x.address as Address);
    merchants = s.slice(3, 8).map((x) => x.address as Address);
    customers = s.slice(8, 10).map((x) => x.address as Address);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    contract = (await ff.getAddress()) as Address;
    for (const a of [funder, ...customers, ...merchants]) await token.mint(a, U(1000));
    // A real RPC answers a reverted call with an error whose `data` is the revert data; Hardhat's in-process provider nests it one level deeper.
    // Presenting it the standard way lets the helper name the contract's error exactly as it does against QIE.
    const transport = custom({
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
    for (const a of [funder, builder, outsider, ...merchants, ...customers]) as.set(a, new FootfallClient(contract, pub, createWalletClient({ account: a, chain: local, transport })));
    reviewer = new FootfallClient(contract, pub); // no wallet: read-only
  });

  /** What a reviewer with no wallet sees right now, built with the app's own data layer. */
  async function review() {
    const state = await web.data.loadState(reviewer, id);
    const history = await web.history.loadHistory(reviewer, id);
    const view = web.data.buildView(state, history);
    const now = Number((await pub.getBlock()).timestamp);
    return { view, now, a: web.analytics.analyse(view, now), next: web.analytics.nextAction(view, now) };
  }
  const bal = (a: Address) => token.balanceOf(a);

  it("a funder creates and funds a programme through the helper: approve exactly the deposit, then create", async () => {
    const now = await time.latest();
    start = now; end = now + 7 * DAY;
    const total = U(5) + U(20);
    await who(funder).ensureAllowance(funder, total);
    expect(await token.allowance(funder, contract)).to.equal(total);
    const made = await who(funder).createProgram(
      { beneficiary: builder, start: BigInt(start), end: BigInt(end), minGap: BigInt(DAY), minAmount: U(0.5) },
      merchants, [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }],
    );
    id = made.programId;
    expect(id).to.equal(1n);
    expect(await bal(contract)).to.equal(total);
    expect(await token.allowance(funder, contract)).to.equal(0n); // the deposit used the whole approval
  });

  it("the reviewer reads the new programme: nothing activated, everything locked, solvent, and the policy hash recomputes", async () => {
    const { view, a, next } = await review();
    expect(view.program.activatedCount).to.equal(0);
    expect(a.counts).to.deep.include({ activated: 0, awaitingFirst: 5, awaitingRepeat: 0 });
    expect(view.escrow).to.deep.include({ deposited: U(25), locked: U(25), earned: 0n, claimed: 0n, refunded: 0n });
    expect(next.kind).to.equal("in-progress");
    expect(next.headline).to.equal("2 more wallets must activate to earn tier 1");
    const sol = await web.solvency.readSolvency(reviewer);
    expect(sol).to.deep.include({ holdings: U(25), liabilities: U(25), solvent: true });
    const check = web.policy.checkPolicyHash({ chainId: local.id, contract, programId: id, terms: view.program.terms, roster: view.roster, stored: view.program.policyHash });
    expect(check.matches).to.equal(true);
    expect(view.roster.map((r) => r.toLowerCase())).to.deep.equal(merchants.map((m) => m.toLowerCase()));
  });

  it("refuses, in the words the app shows: a wallet that is not enrolled, a merchant paying itself, an amount under the minimum", async () => {
    const msg = async (p: Promise<unknown>) => { try { await p; return "no error"; } catch (e) { return explainError(e); } };
    expect(await msg(who(outsider).createInvoice(id, U(1)))).to.match(/not enrolled/);
    expect(await msg(who(merchants[0]).createInvoice(id, U(0.4)))).to.match(/below the programme's minimum/);
    const inv = (await who(merchants[0]).createInvoice(id, U(0.5))).invoiceId;
    invoiceOf.m0first = inv;
    expect(await msg(who(merchants[0]).payInvoice(id, inv))).to.match(/cannot pay/);
    expect(await msg(who(merchants[1]).payInvoice(id, inv))).to.match(/cannot pay/);       // another enrolled wallet
    expect(await msg(who(funder).payInvoice(id, inv))).to.match(/cannot pay/);              // the funder
    expect(await msg(who(builder).payInvoice(id, inv))).to.match(/cannot pay/);             // the builder
  });

  it("a customer pays the first invoice: the merchant waits for the interval, and the reviewer sees exactly that", async () => {
    const before = await bal(merchants[0]);
    const paid = await who(customers[0]).payInvoice(id, invoiceOf.m0first);
    expect(await bal(merchants[0])).to.equal(before + U(0.5)); // the merchant received the exact amount
    expect(paid.hash).to.match(/^0x[0-9a-f]{64}$/);
    const { a, view } = await review();
    expect(a.counts).to.deep.include({ activated: 0, awaitingFirst: 4, awaitingRepeat: 1, eligibleNow: 0 });
    expect(a.by["total-payments"].value).to.equal("1");
    expect(a.by["qualifying-payments"].value).to.equal("1");
    const row = view.timelines[0];
    expect(row.firstPaidAt).to.be.a("number");
    expect(row.repeatEligibleAt).to.equal((row.firstPaidAt as number) + DAY);
    expect(view.events.some((e) => e.name === "InvoicePaid" && e.tx === paid.hash)).to.equal(true);
  });

  it("an early repeat payment is recorded but does not count: still waiting, one additional payment", async () => {
    const inv = (await who(merchants[0]).createInvoice(id, U(0.5))).invoiceId;
    await who(customers[1]).payInvoice(id, inv);
    const { a, view, next } = await review();
    expect(view.program.activatedCount).to.equal(0);
    expect(a.counts).to.deep.include({ awaitingRepeat: 1, eligibleNow: 0, activated: 0 });
    expect(a.by["total-payments"].value).to.equal("2");
    expect(a.by["additional-payments"].value).to.equal("1");
    expect(next.headline).to.equal("2 more wallets must activate to earn tier 1");
  });

  it("when the interval has passed the merchant is eligible, and the next payment activates it", async () => {
    await time.increase(DAY);
    expect((await review()).a.counts).to.deep.include({ eligibleNow: 1, awaitingRepeat: 1, activated: 0 });
    const inv = (await who(merchants[0]).createInvoice(id, U(0.5))).invoiceId;
    await who(customers[0]).payInvoice(id, inv);
    const { a, view } = await review();
    expect(view.program.activatedCount).to.equal(1);
    expect(a.counts).to.deep.include({ activated: 1, eligibleNow: 0 });
    expect(a.by["activation-rate"].value).to.equal("20%");
    expect(view.timelines[0].activated).to.equal(true);
    expect(view.events.some((e) => e.name === "MerchantActivated")).to.equal(true);
  });

  it("a second merchant activates: tier 1 is earned, the reviewer sees it claimable, and nobody can claim or refund it early", async () => {
    const i1 = (await who(merchants[1]).createInvoice(id, U(0.75))).invoiceId;
    await who(customers[0]).payInvoice(id, i1);
    await time.increase(DAY);
    const i2 = (await who(merchants[1]).createInvoice(id, U(0.5))).invoiceId;
    await who(customers[1]).payInvoice(id, i2);
    const { view, next } = await review();
    expect(view.program.activatedCount).to.equal(2);
    expect(view.tiers).to.deep.equal([1, 0]);
    expect(view.escrow).to.deep.include({ earned: U(5), locked: U(20) });
    expect(next.headline).to.equal("Tier 1 is earned. 2 more wallets must activate to earn tier 2");
    expect(next.actions).to.deep.equal([{ tier: 1, kind: "claim", amount: U(5) }]);
    expect(view.events.some((e) => e.name === "TierEarned")).to.equal(true);
    const msg = async (p: Promise<unknown>) => { try { await p; return "no error"; } catch (e) { return explainError(e); } };
    expect(await msg(who(funder).refund(id, 2))).to.match(/has not ended/);
    expect(await msg(who(funder).refund(id, 1))).to.match(/not refundable|not ended/);
  });

  it("the programme ends: the reviewer is told what is open, and the money can only go to the builder and the funder", async () => {
    await time.increaseTo(end + 1);
    const { next } = await review();
    expect(next.kind).to.equal("settle");
    expect(next.actions).to.deep.equal([{ tier: 1, kind: "claim", amount: U(5) }, { tier: 2, kind: "refund", amount: U(20) }]);
    // Anyone may send the settlement; the destination is fixed by the terms.
    const builderBefore = await bal(builder);
    const funderBefore = await bal(funder);
    const claimed = await who(outsider).claim(id, 1);
    const refunded = await who(outsider).refund(id, 2);
    expect(claimed.hash).to.match(/^0x[0-9a-f]{64}$/);
    expect(refunded.hash).to.match(/^0x[0-9a-f]{64}$/);
    expect(await bal(builder)).to.equal(builderBefore + U(5));
    expect(await bal(funder)).to.equal(funderBefore + U(20));
    expect(await bal(outsider)).to.equal(0n); // the account that sent them gained nothing
  });

  it("after settlement the reviewer sees a settled programme, an empty and solvent escrow, and complete evidence", async () => {
    const { view, a, next } = await review();
    expect(view.tiers).to.deep.equal([2, 3]);
    expect(view.escrow).to.deep.include({ deposited: U(25), claimed: U(5), refunded: U(20), earned: 0n, locked: 0n, remaining: 0n });
    expect(next.kind).to.equal("settled");
    expect(a.by.claimed.value?.replace(/ /g, " ")).to.equal("5 QUSDC".replace("QUSDC", a.by.claimed.value!.split(/\s/).pop()!));
    expect(a.payments).to.deep.equal({ known: 5, total: 5, complete: true }); // merchant 1: first, early, activating; merchant 2: first, activating
    expect(a.by["distinct-payers"].value).to.equal("2");
    const sol = await web.solvency.readSolvency(reviewer);
    expect(sol).to.deep.include({ holdings: 0n, liabilities: 0n, solvent: true });
    expect(await bal(contract)).to.equal(0n);
    expect(view.events.map((e) => e.name)).to.include.members(["ProgramCreated", "InvoicePaid", "MerchantActivated", "TierEarned", "Claimed", "Refunded"]);
  });

  it("a settled tier cannot be settled twice", async () => {
    const msg = async (p: Promise<unknown>) => { try { await p; return "no error"; } catch (e) { return explainError(e); } };
    expect(await msg(who(outsider).claim(id, 1))).to.match(/not been earned|nothing to claim/);
    expect(await msg(who(outsider).refund(id, 2))).to.match(/not refundable/);
  });

  it("nothing was created or paid after the end: the window is closed for new invoices", async () => {
    const msg = async (p: Promise<unknown>) => { try { await p; return "no error"; } catch (e) { return explainError(e); } };
    expect(await msg(who(merchants[2]).createInvoice(id, U(1)))).to.match(/not active/);
  });
});
