import { expect } from "chai";
import { outcomeFor, stepsAround, whatIf } from "../web/lib/whatif";
import type { ProgramView } from "../web/lib/data";

// The landing page lets a visitor turn the programme's two rules and see who would still qualify, using the payments the chain
// recorded. These tests pin the rule it replays: the first payment at or above the minimum counts, and the wallet activates on
// the first later payment, also at or above the minimum, that comes at least the repeat interval after it.

const A = "0x00000000000000000000000000000000000000a1" as const;
const B = "0x00000000000000000000000000000000000000b2" as const;
const C = "0x00000000000000000000000000000000000000c3" as const;
const pay = (invoiceId: bigint, at: number, amount: bigint) => ({ invoiceId, at, amount, payer: C, role: "extra" as const });

function view(): ProgramView {
  return {
    start: 1000, end: 1900, minGap: 120,
    timelines: [
      // paid twice, 144 s apart
      { address: A, activated: true, marks: [pay(1n, 1010, 10_000n), pay(3n, 1154, 10_000n)], paidCount: 2, extraCount: 0, hiddenExtras: 0 },
      // paid twice, 148 s apart, plus a payment too soon after the first
      { address: B, activated: true, marks: [pay(2n, 1012, 10_000n), pay(5n, 1050, 10_000n), pay(4n, 1160, 10_000n)], paidCount: 3, extraCount: 1, hiddenExtras: 0 },
      { address: C, activated: false, marks: [], paidCount: 0, extraCount: 0, hiddenExtras: 0 },
    ],
    history: { status: "ready" },
    program: { terms: { threshold1: 2, threshold2: 3 } },
  } as unknown as ProgramView;
}
const rules = (minGap: number, minAmount = 10_000n) => ({ minGap, minAmount });

describe("web/lib/whatif: who would qualify under other rules", () => {
  it("reproduces the real outcome under the real rules", () => {
    const w = whatIf(view(), rules(120));
    expect(w.activated).to.equal(2);
    expect(w.tiers).to.deep.equal([true, false]);
    expect(w.outcomes.get(A.toLowerCase())?.second?.invoiceId).to.equal(3n);
    expect(w.outcomes.get(B.toLowerCase())?.second?.invoiceId).to.equal(4n); // the payment 38 s after the first does not count
  });

  it("a longer interval can disqualify a wallet that qualified", () => {
    const w = whatIf(view(), rules(146)); // 144 s is no longer enough, 148 s still is
    expect(w.activated).to.equal(1);
    expect(w.outcomes.get(A.toLowerCase())?.second).to.equal(undefined);
    expect(w.outcomes.get(B.toLowerCase())?.second?.invoiceId).to.equal(4n);
    expect(w.tiers).to.deep.equal([false, false]);
  });

  it("the second payment must be at least the interval after the first: exactly the interval counts, a second short does not", () => {
    const t = view().timelines[0];
    expect(outcomeFor(t, rules(144), 1000, 1900).second?.invoiceId).to.equal(3n);
    expect(outcomeFor(t, rules(145), 1000, 1900).second).to.equal(undefined);
  });

  it("a higher minimum can leave a wallet with no counted payment at all", () => {
    const w = whatIf(view(), rules(120, 20_000n));
    expect(w.activated).to.equal(0);
    expect(w.outcomes.get(A.toLowerCase())?.first).to.equal(undefined);
  });

  it("a shorter interval lets a payment that came too soon count as the activating one", () => {
    const o = outcomeFor(view().timelines[1], rules(30), 1000, 1900);
    expect(o.first?.invoiceId).to.equal(2n);
    expect(o.second?.invoiceId).to.equal(5n); // 38 s after the first is now enough
  });

  it("says so when it cannot see every payment", () => {
    const v = view();
    expect(whatIf(v, rules(120)).complete).to.equal(true);
    (v.timelines[0] as { hiddenExtras: number }).hiddenExtras = 2;
    expect(whatIf(v, rules(120)).complete).to.equal(false);
    expect(whatIf({ ...v, history: { status: "loading" } } as unknown as ProgramView, rules(120)).complete).to.equal(false);
  });

  it("knob positions are the real value and its neighbours, sorted, without repeats", () => {
    expect(stepsAround(120, [0.25, 0.5, 1, 1.5, 2, 4])).to.deep.equal([30, 60, 120, 180, 240, 480]);
    expect(stepsAround(60, [0.5, 1, 2])).to.deep.equal([30, 60, 120]);
  });
});
