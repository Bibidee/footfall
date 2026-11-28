import { expect } from "chai";
import { analyse as analyseRaw, nextAction as nextActionRaw, walletStatus } from "../web/lib/analytics";
import type { ProgramView } from "../web/lib/data";

// Programme analytics state a numerator and a denominator for every figure, take contract state as exact, and call an event-based figure
// a lower bound ("at least") whenever the events do not cover every payment the contract counted. The fixture is the shape of the seeded
// pilot: five wallets, a day between payments, one week.

const S = 1_000_000;
const DAY = 86_400;
const U = (n: number) => BigInt(Math.round(n * 1e6));
const w = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const FUNDER = w(0xf0), BUILDER = w(0xb0), C1 = w(0xc1), C2 = w(0xc2);
const [M1, M2, M3, M4, M5] = [w(0x11), w(0x12), w(0x13), w(0x14), w(0x15)];

// Amounts are joined to their unit by a no-break space so "20 QUSDC" never splits across lines; the tests read them with a plain space.
const plain = (s: string | undefined) => s?.replace(/\u00A0/g, " ");
function analyse(v: ProgramView, now: number) {
  const a = analyseRaw(v, now);
  for (const m of a.metrics) { m.value = plain(m.value); m.basis = plain(m.basis)!; m.note = plain(m.note); }
  return a;
}
function nextAction(v: ProgramView, now: number, account?: string) {
  const n = nextActionRaw(v, now, account);
  return { ...n, headline: plain(n.headline)!, detail: plain(n.detail) };
}

type Mark = { invoiceId: bigint; at: number; amount: bigint; payer: `0x${string}`; role: "first" | "activation" | "extra" };
const mk = (id: number, at: number, amt: number, payer: `0x${string}`, role: Mark["role"]): Mark => ({ invoiceId: BigInt(id), at, amount: U(amt), payer, role });

const tl = (address: `0x${string}`, o: { first?: number; activated?: number; paid: number; marks: Mark[]; extra?: number }) => ({
  address, activated: o.activated !== undefined, firstPaidAt: o.first, activatedAt: o.activated,
  repeatEligibleAt: o.first !== undefined ? o.first + DAY : undefined, marks: o.marks, paidCount: o.paid, extraCount: o.extra ?? 0, hiddenExtras: 0,
});

function pilot(over: { withExtras?: boolean; events?: object[]; tiers?: [number, number]; activated?: number } = {}): ProgramView {
  const extras = over.withExtras !== false;
  const timelines = [
    tl(M1, { first: S, activated: S + 90_000, paid: 2, marks: [mk(1, S, 0.5, C1, "first"), mk(6, S + 90_000, 0.5, C2, "activation")] }),
    tl(M2, { first: S + 3600, activated: S + 100_000, paid: 3, extra: 1, marks: [mk(2, S + 3600, 0.5, C2, "first"), mk(7, S + 100_000, 0.5, C1, "activation"), ...(extras ? [mk(8, S + 101_000, 0.5, C2, "extra")] : [])] }),
    tl(M3, { first: S + 10_800, paid: 1, marks: [mk(3, S + 10_800, 0.5, C1, "first")] }),
    tl(M4, { first: S + 18_000, paid: 2, extra: 1, marks: [mk(4, S + 18_000, 0.75, C2, "first"), ...(extras ? [mk(5, S + 30_000, 0.6, C1, "extra")] : [])] }),
    tl(M5, { paid: 0, marks: [] }),
  ];
  return {
    id: 2n,
    program: { terms: { funder: FUNDER, beneficiary: BUILDER, start: BigInt(S), end: BigInt(S + 7 * DAY), minGap: BigInt(DAY), minAmount: U(0.5), threshold1: 2, amount1: U(5), threshold2: 4, amount2: U(20) }, rosterSize: 5, activatedCount: over.activated ?? 2 },
    escrow: { deposited: U(25), earned: U(5), locked: U(20), claimed: 0n, refunded: 0n, remaining: U(25) },
    tiers: over.tiers ?? [1, 0],
    start: S, end: S + 7 * DAY, minGap: DAY, chainNow: S + 110_000, fetchedAt: 0,
    timelines, events: over.events ?? [], history: { status: "ready" }, rehearsal: false,
  } as unknown as ProgramView;
}

describe("web/lib/analytics: where each wallet stands", () => {
  const v = pilot();
  const st = (i: number, now: number) => walletStatus(v.timelines[i], v, now);

  it("calls an activated wallet activated at any time, even after the window", () => {
    expect(st(0, S + 110_000)).to.deep.equal({ kind: "activated", at: S + 90_000 });
    expect(st(0, S + 99 * DAY)).to.deep.equal({ kind: "activated", at: S + 90_000 });
  });

  it("waits for a first payment while the window is open, and closes the account of a wallet that never got one", () => {
    expect(st(4, S + 110_000)).to.deep.equal({ kind: "awaiting-first" });
    expect(st(4, S + 7 * DAY)).to.deep.equal({ kind: "closed", hadFirst: false });
  });

  it("separates a wallet still inside its interval from one that is eligible for the repeat payment", () => {
    expect(st(2, S + 50_000)).to.deep.equal({ kind: "awaiting-repeat", eligibleAt: S + 10_800 + DAY });
    expect(st(2, S + 10_800 + DAY - 1)).to.deep.include({ kind: "awaiting-repeat" });
    expect(st(2, S + 10_800 + DAY)).to.deep.equal({ kind: "eligible", since: S + 10_800 + DAY });
  });

  it("closes a wallet that had a first payment but never activated", () => {
    expect(st(2, S + 7 * DAY + 1)).to.deep.equal({ kind: "closed", hadFirst: true });
  });
});

describe("web/lib/analytics: figures and their coverage", () => {
  const whole = pilot({ events: [] });
  const now = S + 110_000;

  it("counts wallets by where they stand, all from contract state", () => {
    const a = analyse(whole, now);
    expect(a.counts).to.deep.equal({ activated: 2, awaitingFirst: 1, awaitingRepeat: 2, eligibleNow: 2, closedWithoutFirst: 0, closedAfterFirst: 0 });
    expect(a.by.activated.value).to.equal("2 of 5");
    expect(a.by["activation-rate"].value).to.equal("40%");
    expect(a.by["awaiting-first"].value).to.equal("1 of 5");
    expect(a.by["awaiting-repeat"].value).to.equal("2 of 5");
    expect(a.by["eligible-now"].value).to.equal("2 of 5");
    for (const id of ["activated", "activation-rate", "awaiting-first", "awaiting-repeat", "eligible-now"]) expect(a.by[id].source).to.equal("contract state");
  });

  it("tells a wallet inside its interval from one that is eligible, as the clock moves", () => {
    const early = analyse(whole, S + 50_000);
    expect(early.by["awaiting-repeat"].value).to.equal("2 of 5");
    expect(early.by["eligible-now"].value).to.equal("0 of 5");
    const closed = analyse(whole, S + 8 * DAY);
    expect(closed.counts).to.deep.include({ closedWithoutFirst: 1, closedAfterFirst: 2, awaitingFirst: 0, awaitingRepeat: 0 });
  });

  it("separates all payments, qualifying payments and additional payments, exactly", () => {
    const a = analyse(whole, now);
    expect(a.by["total-payments"].value).to.equal("8");
    expect(a.by["qualifying-payments"].value).to.equal("6"); // m1 2, m2 2, m3 1, m4 1
    expect(a.by["additional-payments"].value).to.equal("2"); // m2's third and m4's early second
    expect(Number(a.by["total-payments"].value)).to.equal(Number(a.by["qualifying-payments"].value) + Number(a.by["additional-payments"].value));
  });

  it("states gross volume and distinct payers exactly when every payment is known", () => {
    const a = analyse(whole, now);
    expect(a.payments).to.deep.equal({ known: 8, total: 8, complete: true });
    expect(a.by["gross-volume"].value).to.equal("4.35 QUSDC");
    expect(a.by["gross-volume"].complete).to.equal(true);
    expect(a.by["distinct-payers"].value).to.equal("2");
    expect(a.by["gross-volume"].source).to.equal("event history");
  });

  it("calls the same figures a lower bound when some payments are not known", () => {
    const a = analyse(pilot({ withExtras: false }), now);
    expect(a.payments).to.deep.equal({ known: 6, total: 8, complete: false });
    expect(a.by["gross-volume"].value).to.equal("at least 3.25 QUSDC");
    expect(a.by["gross-volume"].complete).to.equal(false);
    expect(a.by["gross-volume"].note).to.match(/lower bound/);
    expect(a.by["distinct-payers"].value).to.equal("at least 2");
    // The exact figures stay exact: they never depended on history.
    expect(a.by["total-payments"].value).to.equal("8");
    expect(a.by["total-payments"].complete).to.equal(true);
  });

  it("takes payments from events as well as from contract state, once, never twice", () => {
    const events = [
      { name: "InvoicePaid", args: { invoiceId: 8n, amount: U(0.5), payer: C2 } },
      { name: "InvoicePaid", args: { invoiceId: 5n, amount: U(0.6), payer: C1 } },
      { name: "InvoicePaid", args: { invoiceId: 1n, amount: U(0.5), payer: C1 } }, // also in the first-payment mark
    ];
    const a = analyse(pilot({ withExtras: false, events }), now);
    expect(a.payments).to.deep.equal({ known: 8, total: 8, complete: true });
    expect(a.by["gross-volume"].value).to.equal("4.35 QUSDC");
  });

  it("divides funding only when someone has activated, and says what it divided", () => {
    const a = analyse(whole, now);
    expect(a.by.committed.value).to.equal("25 QUSDC");
    expect(a.by["cost-per-activated"].value).to.equal("12.5 QUSDC"); // 25 / 2
    expect(a.by["cost-per-activated"].basis).to.match(/25 QUSDC committed ÷ 2 activated/);
    expect(a.by["earned-per-activated"].value).to.equal("2.5 QUSDC"); // (5 earned + 0 claimed) / 2
    const none = analyse(pilot({ activated: 0 }), now);
    expect(none.by["cost-per-activated"].value).to.equal(undefined);
    expect(none.by["earned-per-activated"].value).to.equal(undefined);
    expect(none.by["cost-per-activated"].note).to.match(/no wallet has activated/);
  });

  it("counts claimed funding as claimed, not as earned-and-waiting", () => {
    const v = pilot({ tiers: [2, 0] });
    v.escrow = { deposited: U(25), earned: 0n, locked: U(20), claimed: U(5), refunded: 0n, remaining: U(20) } as ProgramView["escrow"];
    const a = analyse(v, now);
    expect(a.by.claimed.value).to.equal("5 QUSDC");
    expect(a.by["earned-per-activated"].value).to.equal("2.5 QUSDC"); // claimed funding is earned funding
  });

  it("states the duration of the window", () => {
    expect(analyse(whole, now).by.duration.value).to.equal("7 d 0 h");
  });

  it("never uses the word retention", () => {
    const a = analyse(whole, now);
    // The word appears once, in the sentence that says what the activation rate is not.
    for (const m of a.metrics) expect(`${m.label} ${m.basis} ${m.note ?? ""}`.toLowerCase().replace("not customer retention", "")).to.not.match(/retention|retained/);
    expect(a.by["activation-rate"].basis).to.match(/not customer retention/);
  });

  it("gives every figure a basis and a source", () => {
    for (const m of analyse(whole, now).metrics) {
      expect(m.basis.length, m.id).to.be.greaterThan(20);
      expect(["contract state", "event history"]).to.include(m.source);
    }
  });
});

describe("web/lib/analytics: what can be done now", () => {
  const base = pilot();
  const inWindow = S + 2 * DAY;

  it("before the start, says when it opens", () => {
    const n = nextAction(base, S - 100);
    expect(n.kind).to.equal("not-started");
    expect(n.headline).to.match(/^Opens /);
    expect(n.actions).to.deep.equal([]);
  });

  it("while tier 1 is unmet, says how many more activations it needs and how long is left", () => {
    const v = pilot({ tiers: [0, 0], activated: 1 });
    const n = nextAction(v, inWindow);
    expect(n.kind).to.equal("in-progress");
    expect(n.headline).to.equal("1 more wallet must activate to earn tier 1");
    expect(n.detail).to.match(/left in the programme window/);
  });

  it("when tier 1 is earned, points at tier 2 and offers the claim", () => {
    const n = nextAction(pilot({ tiers: [1, 0], activated: 2 }), inWindow);
    expect(n.headline).to.equal("Tier 1 is earned. 2 more wallets must activate to earn tier 2");
    expect(n.actions).to.deep.equal([{ tier: 1, kind: "claim", amount: U(5) }]);
  });

  it("when both tiers are earned inside the window, says so", () => {
    const n = nextAction(pilot({ tiers: [1, 1], activated: 4 }), inWindow);
    expect(n.kind).to.equal("all-earned");
    expect(n.actions.map((a) => a.tier)).to.deep.equal([1, 2]);
  });

  it("after the end, lists the claim and the refund and says who each is for", () => {
    const v = pilot({ tiers: [1, 0], activated: 2 });
    const end = S + 7 * DAY + 5;
    const anyone = nextAction(v, end);
    expect(anyone.kind).to.equal("settle");
    expect(anyone.actions).to.deep.equal([{ tier: 1, kind: "claim", amount: U(5) }, { tier: 2, kind: "refund", amount: U(20) }]);
    expect(anyone.headline).to.equal("Open: claim tier 1 (5 QUSDC); refund tier 2 (20 QUSDC)");
    expect(nextAction(v, end, BUILDER).headline).to.equal("You can claim tier 1 (5 QUSDC)");
    expect(nextAction(v, end, FUNDER.toUpperCase().replace("0X", "0x")).headline).to.equal("You can refund tier 2 (20 QUSDC)");
    expect(anyone.detail).to.match(/Anyone can send these/);
  });

  it("after the end with everything claimed or refunded, says settled", () => {
    const n = nextAction(pilot({ tiers: [2, 3], activated: 2 }), S + 8 * DAY);
    expect(n.kind).to.equal("settled");
    expect(n.actions).to.deep.equal([]);
  });
});
