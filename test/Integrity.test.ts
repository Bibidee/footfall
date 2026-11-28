import { expect } from "chai";
import { analyseIntegrity, DEFAULT_INTEGRITY_CONFIG, paymentRecords } from "../web/lib/integrity";
import type { ProgramView } from "../web/lib/data";

// The integrity engine reads one programme's payments and states how they are distributed. These tests build programmes whose answers can be
// worked out by hand, and pin the numbers, the thresholds at their exact boundaries, the way partial evidence is reported, and that the
// result does not depend on the order the events arrive in. The original default programme (0.5 minimum, 2 wallets for 5, 4 for 20) is the
// worked example for exposure.

const S = 1_000_000;
const DAY = 86_400;
const U = (n: number) => BigInt(Math.round(n * 1e6));
const w = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const FUNDER = w(0xf0), BUILDER = w(0xb0);
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const P = [w(0xc1), w(0xc2), w(0xc3), w(0xc4)];

type Pay = { id: number; at: number; amount: bigint; payer: `0x${string}`; role: "first" | "activation" | "extra" };
type M = { address: `0x${string}`; pays: Pay[] };

const pay = (id: number, at: number, amount: number | bigint, payer: `0x${string}`, role: Pay["role"]): Pay => ({ id, at, amount: typeof amount === "bigint" ? amount : U(amount), payer, role });

function view(ms: M[], o: { min?: bigint; gap?: number; end?: number; t1?: number; a1?: bigint; t2?: number; a2?: bigint; withTx?: boolean; history?: ProgramView["history"]; dropEvents?: number[]; dupEvents?: boolean; block?: bigint } = {}): ProgramView {
  const min = o.min ?? U(0.5);
  const gap = o.gap ?? DAY;
  const end = o.end ?? S + 7 * DAY;
  const withTx = o.withTx !== false;
  const merchants = ms.map((m) => {
    const first = m.pays.find((p) => p.role === "first");
    const act = m.pays.find((p) => p.role === "activation");
    return {
      address: m.address, enrolled: true, activated: !!act,
      firstPaidAt: BigInt(first?.at ?? 0), activatedAt: BigInt(act?.at ?? 0), firstInvoiceId: BigInt(first?.id ?? 0), activationInvoiceId: BigInt(act?.id ?? 0), paidCount: m.pays.length,
    };
  });
  const timelines = ms.map((m) => {
    const first = m.pays.find((p) => p.role === "first");
    const act = m.pays.find((p) => p.role === "activation");
    return {
      address: m.address, activated: !!act, firstPaidAt: first?.at, activatedAt: act?.at, repeatEligibleAt: first ? first.at + gap : undefined,
      marks: m.pays.filter((p) => p.role !== "extra" || !o.dropEvents?.includes(p.id)).map((p) => ({ invoiceId: BigInt(p.id), at: p.at, amount: p.amount, payer: p.payer, tx: withTx ? tx(p.id) : undefined, role: p.role })),
      paidCount: m.pays.length, extraCount: m.pays.filter((p) => p.role === "extra").length, hiddenExtras: 0,
    };
  });
  const events = ms.flatMap((m) => m.pays.filter((p) => withTx && !o.dropEvents?.includes(p.id)).map((p) => ({ name: "InvoicePaid", tx: tx(p.id), block: 1n, logIndex: 0, time: p.at, args: { programId: 1n, invoiceId: BigInt(p.id), merchant: m.address, payer: p.payer, amount: p.amount } })));
  const evs = o.dupEvents ? [...events, ...events] : events;
  return {
    id: 1n,
    program: { terms: { funder: FUNDER, beneficiary: BUILDER, start: BigInt(S), end: BigInt(end), minGap: BigInt(gap), minAmount: min, threshold1: o.t1 ?? 2, amount1: o.a1 ?? U(5), threshold2: o.t2 ?? 4, amount2: o.a2 ?? U(20) }, rosterSize: ms.length, activatedCount: merchants.filter((m) => m.activated).length },
    merchants, timelines, events: evs,
    history: o.history ?? { status: "ready", source: "explorer", complete: true },
    chainNow: S + 3 * DAY, chainBlock: o.block, start: S, end, minGap: gap,
  } as unknown as ProgramView;
}

const M4 = [w(0x11), w(0x12), w(0x13), w(0x14)];
/** Four merchants, each paid twice a day apart; `payer(i, k)` names who paid merchant i's kth qualifying payment. */
function four(payer: (i: number, k: number) => `0x${string}`, o: Parameters<typeof view>[1] & { amount?: (i: number, k: number) => number | bigint; delay?: (i: number) => number } = {}) {
  return view(M4.map((address, i) => ({
    address,
    pays: [
      pay(i * 2 + 1, S + i * 1000, o.amount?.(i, 0) ?? 0.5, payer(i, 0), "first"),
      pay(i * 2 + 2, S + i * 1000 + DAY + (o.delay?.(i) ?? 5000), o.amount?.(i, 1) ?? 0.5, payer(i, 1), "activation"),
    ],
  })), o);
}
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? v.toString() : v));

describe("web/lib/integrity: payer concentration", () => {
  it("one payer behind every payment: a single distinct payer, 100% share, the maximum index, and the shared payer named with its merchants", () => {
    const r = analyseIntegrity(four(() => P[0]));
    expect(r.distinctPayers).to.equal(1);
    expect(r.payers[0]).to.deep.include({ payer: P[0], payments: 8, volume: U(4) });
    expect(r.payers[0].paymentShare?.text).to.equal("100");
    expect(r.payers[0].volumeShare?.text).to.equal("100");
    expect(r.concentration.hhiByPayments?.text).to.equal("10000");
    expect(r.concentration.largest?.payer).to.equal(P[0]);
    expect(r.concentration.sharedPayers).to.have.length(1);
    expect(r.concentration.sharedPayers[0].merchants).to.have.length(4);
  });

  it("four payers sharing the payments equally: four distinct payers, 25% each, an index of 2,500, and each paying two merchants", () => {
    // merchant i's first payment by payer i, its second by payer (i+1) mod 4: every payer made 2 payments, to 2 merchants
    const r = analyseIntegrity(four((i, k) => P[(i + k) % 4]));
    expect(r.distinctPayers).to.equal(4);
    for (const p of r.payers) { expect(p.payments).to.equal(2); expect(p.paymentShare?.text).to.equal("25"); expect(p.merchants).to.have.length(2); }
    expect(r.concentration.hhiByPayments?.text).to.equal("2500");
    expect(r.concentration.hhiByPayments).to.deep.include({ numerator: 4n * 4n * 10_000n, denominator: 64n }); // sum of squares x 10,000 over N squared, exactly
  });

  it("a different payer for each merchant: four payers, each paying one merchant twice, none shared", () => {
    const r = analyseIntegrity(four((i) => P[i]));
    expect(r.distinctPayers).to.equal(4);
    expect(r.concentration.sharedPayers).to.deep.equal([]);
    expect(r.repeat.samePayerBothPayments).to.equal(4);
  });

  it("concentration by volume differs from concentration by count when amounts differ", () => {
    // payer 0 pays 3 merchants at 0.5 and one at 9.5; payer 1 pays the rest at 0.5
    const r = analyseIntegrity(four((i, k) => (i === 0 ? P[0] : P[1]), { amount: (i, k) => (i === 0 && k === 1 ? 9.5 : 0.5) }));
    const p0 = r.payers.find((p) => p.payer === P[0])!;
    expect(p0.payments).to.equal(2);
    expect(p0.paymentShare?.text).to.equal("25");
    expect(p0.volumeShare?.text).to.equal("76.9"); // (0.5 + 9.5) / (0.5 + 9.5 + 6 x 0.5) = 10 / 13
    expect(r.concentration.hhiByVolume?.text).to.not.equal(r.concentration.hhiByPayments?.text);
  });

  it("orders payers by payments, then volume, then address, so ties never reorder between runs", () => {
    const r = analyseIntegrity(four((i, k) => P[(i + k) % 4]));
    expect(r.payers.map((p) => p.payer)).to.deep.equal([...P].sort());
  });
});

describe("web/lib/integrity: repeat payments", () => {
  it("separates a repeat paid by the same address from one paid by a different address, and says independent retention is not established", () => {
    const r = analyseIntegrity(four((i, k) => (i < 2 ? P[0] : P[k])));
    expect(r.repeat).to.deep.include({ activated: 4, samePayerBothPayments: 2, differentPayers: 2 });
    expect(r.repeat.note).to.match(/not the same as an independent customer coming back/);
    expect(r.activations[0]).to.deep.include({ firstPayer: P[0], activatingPayer: P[0], samePayer: true, requiredSeconds: DAY });
  });

  it("records the actual interval, the required interval and the slack for each activated merchant, with its transactions", () => {
    const r = analyseIntegrity(four(() => P[0], { delay: () => 7200 }));
    const a = r.activations[0];
    expect(a.elapsedSeconds).to.equal(DAY + 7200);
    expect(a.slackSeconds).to.equal(7200);
    expect(a.firstTx).to.equal(tx(1));
    expect(a.activationTx).to.equal(tx(2));
  });

  it("lists only merchants the contract activated", () => {
    const v = view([{ address: M4[0], pays: [pay(1, S, 0.5, P[0], "first")] }, { address: M4[1], pays: [] }]);
    expect(analyseIntegrity(v).activations).to.deep.equal([]);
  });
});

describe("web/lib/integrity: amounts", () => {
  it("counts payments at exactly the minimum, the bands, the median and the extremes", () => {
    const amounts = [0.5, 0.5, 0.5, 0.5, 0.5, 0.75, 1.0, 6.0]; // eight qualifying payments
    const r = analyseIntegrity(four((i) => P[i], { amount: (i, k) => amounts[i * 2 + k] }));
    expect(r.minimum.equalToMinimum.count).to.equal(5);
    expect(r.minimum.equalToMinimum.of).to.equal(8);
    expect(r.minimum.equalToMinimum.share?.text).to.equal("62.5");
    expect(r.minimum.bands.map((b) => b.count)).to.deep.equal([5, 2, 0, 1]); // =min, up to 2x (0.75, 1.0), up to 10x = 5.0 (none), above that (6.0)
    expect(r.minimum.median).to.equal(U(0.5)); // sorted: 0.5 x5, 0.75, 1.0, 6.0: middle two are 0.5 and 0.5
    expect(r.minimum.smallest).to.equal(U(0.5));
    expect(r.minimum.largest).to.equal(U(6));
  });

  it("takes the median of an even count as the average of the middle two, rounded down to the smallest unit", () => {
    const r = analyseIntegrity(four((i) => P[i], { amount: (i, k) => [0.5, 0.5, 0.5, 0.5, 1, 1, 1.000001, 2][i * 2 + k] }));
    expect(r.minimum.median).to.equal((U(0.5) + U(1)) / 2n); // sorted middle two: 0.5 and 1
    const odd = analyseIntegrity(view([{ address: M4[0], pays: [pay(1, S, 0.5, P[0], "first"), pay(2, S + DAY + 5, 0.9, P[0], "activation")] }, { address: M4[1], pays: [pay(3, S, 0.7, P[1], "first")] }]));
    expect(odd.minimum.median).to.equal(U(0.7));
  });

  it("is exact for amounts far beyond what a double can hold", () => {
    const big = 10n ** 30n + 1n;
    const r = analyseIntegrity(four(() => P[0], { min: big, amount: () => big, a1: big * 10n, a2: big * 20n }));
    expect(r.minimum.equalToMinimum.count).to.equal(8);
    expect(r.payers[0].volume).to.equal(8n * big);
    expect(r.concentration.hhiByVolume?.text).to.equal("10000");
    expect(r.exposure.g1).to.equal(2n * big * 2n);
  });
});

describe("web/lib/integrity: timing, at the exact boundaries", () => {
  it("calls a repeat immediate when it lands within the threshold after eligibility, inclusive, and not beyond it", () => {
    const t = DEFAULT_INTEGRITY_CONFIG.immediateMaxSeconds; // a 1-day interval: 10% is 8,640 s, clamped to 3,600 s
    const r = analyseIntegrity(four(() => P[0], { delay: (i) => [t, t + 1, 0, 100_000][i] }));
    expect(r.thresholds.immediateSeconds).to.equal(3600);
    expect(r.timing.immediateRepeats.items.map((x) => x.afterEligibleSeconds)).to.deep.equal([0, t]);
    expect(r.timing.immediateRepeats.count).to.equal(2);
    expect(r.timing.immediateRepeats.of).to.equal(4);
  });

  it("derives the threshold from the interval, between its floor and its ceiling", () => {
    expect(analyseIntegrity(four(() => P[0], { gap: 120 })).thresholds.immediateSeconds).to.equal(300);        // 10% of 120 s is 12 s: floor
    expect(analyseIntegrity(four(() => P[0], { gap: 20_000 })).thresholds.immediateSeconds).to.equal(2000);    // 10% of 20,000 s
    expect(analyseIntegrity(four(() => P[0], { gap: 7 * DAY })).thresholds.immediateSeconds).to.equal(3600);  // ceiling
  });

  it("groups activations no further apart than the window into one cluster, and splits them one second beyond it", () => {
    const w1 = DEFAULT_INTEGRITY_CONFIG.clusterWindowSeconds;
    // activation times are first + DAY + delay: with first payments 0 s apart the activations are `delay` apart
    const at = (gaps: number[]) => {
      const v = view(M4.map((address, i) => ({ address, pays: [pay(i * 2 + 1, S, 0.5, P[i], "first"), pay(i * 2 + 2, S + DAY + gaps.slice(0, i).reduce((a, b) => a + b, 0) + 10, 0.5, P[i], "activation")] })));
      return analyseIntegrity(v).timing.activationClusters;
    };
    expect(at([w1, w1, w1])).to.have.length(1);              // each within the window of the one before: one cluster of four
    expect(at([w1, w1, w1])[0].merchants).to.have.length(4);
    expect(at([w1 + 1, w1, w1 + 1])).to.have.length(1);      // two clusters of... only the middle pair
    expect(at([w1 + 1, w1, w1 + 1])[0].merchants).to.have.length(2);
    expect(at([w1 + 1, w1 + 1, w1 + 1])).to.deep.equal([]);  // no two within the window: nothing to report
  });

  it("counts payments in the last tenth of the window, inclusive at the boundary", () => {
    const end = S + 10 * DAY;
    const from = end - Math.floor(((end - S) * 1000) / 10_000); // 1 day before the end
    const v = view([
      { address: M4[0], pays: [pay(1, from - 1, 0.5, P[0], "first"), pay(2, from, 0.5, P[0], "activation")] },
      { address: M4[1], pays: [pay(3, from + 5, 0.5, P[1], "first")] },
    ], { end, gap: 3600 });
    const r = analyseIntegrity(v);
    expect(r.thresholds.nearEndFrom).to.equal(from);
    expect(r.timing.nearEnd.count).to.equal(2); // the one at `from` and the one after it; the one a second before is out
    expect(r.timing.nearEnd.of).to.equal(3);
  });

  it("finds repeated payments made before eligibility, per the merchant's own first payment", () => {
    const v = view([
      { address: M4[0], pays: [pay(1, S, 0.5, P[0], "first"), pay(2, S + 100, 0.5, P[1], "extra"), pay(3, S + DAY - 1, 0.5, P[1], "extra"), pay(4, S + DAY, 0.5, P[2], "activation")] },
    ]);
    const r = analyseIntegrity(v);
    expect(r.timing.earlyRepeats.count).to.equal(2); // two additional payments before first + interval; the activating one at exactly eligibility is not early
    expect(r.timing.earlyRepeats.of).to.equal(2);
    expect(r.timing.earlyRepeats.complete).to.equal(true);
  });
});

describe("web/lib/integrity: evidence coverage", () => {
  it("partial history: additional payments missing, observations about them marked as lower bounds, qualifying analysis intact", () => {
    const m: M[] = [{ address: M4[0], pays: [pay(1, S, 0.5, P[0], "first"), pay(2, S + 100, 0.5, P[1], "extra"), pay(3, S + DAY + 5, 0.5, P[0], "activation")] }];
    const r = analyseIntegrity(view(m, { dropEvents: [2], history: { status: "ready", source: "explorer", complete: false, note: "The explorer returned its maximum." } }));
    expect(r.evidence).to.deep.include({ historyComplete: false, paymentsKnown: 2, paymentsTotal: 3, source: "explorer" });
    expect(r.timing.earlyRepeats.complete).to.equal(false);
    expect(r.qualifying).to.have.length(2);
    expect(r.limitations.join(" ")).to.match(/Event history is incomplete/);
  });

  it("missing transaction evidence: qualifying payments are still analysed, and the report says some links are missing", () => {
    const r = analyseIntegrity(four(() => P[0], { withTx: false }));
    expect(r.qualifying).to.have.length(8);
    expect(r.qualifying.every((p) => p.tx === undefined)).to.equal(true);
    expect(r.limitations.join(" ")).to.match(/no transaction link/);
    expect(r.activations[0].firstTx).to.equal(undefined);
  });

  it("an index that is down: contract state only, said plainly, with nothing invented", () => {
    const r = analyseIntegrity(four(() => P[0], { history: { status: "unavailable", note: "Neither the explorer nor the RPC answered." } }));
    expect(r.evidence.source).to.equal("contract state only");
    expect(r.evidence.note).to.match(/Neither/);
    expect(r.limitations.join(" ")).to.match(/could not be loaded/);
    expect(r.qualifying).to.have.length(8);
    const loading = analyseIntegrity(four(() => P[0], { history: { status: "loading" } }));
    expect(loading.limitations.join(" ")).to.match(/still loading/);
  });

  it("duplicate events are counted once", () => {
    const v = four((i) => P[i], { dupEvents: true });
    expect(paymentRecords(v)).to.have.length(8);
    const r = analyseIntegrity(v);
    expect(r.evidence.paymentsKnown).to.equal(8);
    expect(r.payers.reduce((n, p) => n + p.payments, 0)).to.equal(8);
  });

  it("takes the payment's role from contract state even when only the event is known", () => {
    const v = four(() => P[0]);
    for (const tl of v.timelines) tl.marks = []; // nothing from state marks: events alone
    const recs = paymentRecords(v);
    expect(recs.filter((p) => p.role === "first")).to.have.length(4);
    expect(recs.filter((p) => p.role === "activation")).to.have.length(4);
  });

  it("carries the snapshot: programme, block, timestamp", () => {
    const r = analyseIntegrity(four(() => P[0], { block: 12345n }));
    expect(r.programmeId).to.equal("1");
    expect(r.snapshot).to.deep.equal({ blockNumber: 12345n, timestamp: S + 3 * DAY });
  });
});

describe("web/lib/integrity: exposure, and refusing to score", () => {
  it("reports the original default programme's exposure exactly", () => {
    const e = analyseIntegrity(four(() => P[0])).exposure;
    expect(e.valid).to.equal(true);
    expect([e.g1, e.g2, e.gIncremental, e.totalFunding]).to.deep.equal([U(2), U(4), U(2), U(25)]);
    expect([e.tier1?.text, e.cumulative?.text, e.marginal?.text]).to.deep.equal(["2.5", "6.25", "10"]);
  });

  it("does not throw on invalid terms and reports them as invalid", () => {
    const e = analyseIntegrity(four(() => P[0], { t1: 4, t2: 4 })).exposure;
    expect(e.valid).to.equal(false);
    expect(e.problems.length).to.be.greaterThan(0);
  });

  it("has no score, rank or verdict anywhere in its output", () => {
    const r = analyseIntegrity(four(() => P[0]));
    const text = json(r).toLowerCase();
    for (const word of ["score", "fraud", "suspicious", "risk", "rating", "verdict", "malicious"]) expect(text, word).to.not.include(`"${word}`);
    for (const line of r.limitations) expect(line.toLowerCase()).to.not.match(/\b(fraudulent|malicious)\b/);
  });

  it("is reproducible: the same programme gives the same report, whatever order the events and marks arrive in", () => {
    const a = four((i, k) => P[(i + k) % 4], { amount: (i, k) => 0.5 + i * 0.25 + k });
    const b = four((i, k) => P[(i + k) % 4], { amount: (i, k) => 0.5 + i * 0.25 + k });
    b.events = [...b.events].reverse();
    for (const tl of b.timelines) tl.marks = [...tl.marks].reverse();
    expect(json(analyseIntegrity(b))).to.equal(json(analyseIntegrity(a)));
    expect(json(analyseIntegrity(a))).to.equal(json(analyseIntegrity(a)));
  });

  it("shows its thresholds so every observation can be re-derived", () => {
    const r = analyseIntegrity(four(() => P[0]));
    expect(r.thresholds).to.include.keys("immediateBps", "immediateSeconds", "clusterWindowSeconds", "clusterMin", "nearEndBps", "nearEndFrom", "sharedPayerMin", "bandMultiples");
  });
});
