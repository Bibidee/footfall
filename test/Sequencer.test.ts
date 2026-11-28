import { expect } from "chai";
import { amountLadder, fmtKnobTime, fractionOf, gateFor, intervalLadder, ledsFor, spanOf, stepCount, stepOf } from "../web/lib/sequencer";
import type { ProgramView } from "../web/lib/data";

// The landing page draws a programme as an instrument: wallets are tracks, the window is cut into steps, each payment lights a pad,
// and two knobs let a visitor ask what the same payments would have done under another policy. These tests pin the arithmetic that
// decides where each light goes and which values a knob stops at, using the shape of programme #1 on QIE mainnet (a rehearsal:
// 15 minutes, a 2 minute interval, two wallets paid twice, one payment too soon after the first).

const A = "0x00000000000000000000000000000000000000a1" as const;
const B = "0x00000000000000000000000000000000000000b2" as const;
const C = "0x00000000000000000000000000000000000000c3" as const;
const P = "0x00000000000000000000000000000000000000d4" as const;
const mark = (invoiceId: bigint, at: number, role: "first" | "activation" | "extra", amount = 10_000n) => ({ invoiceId, at, amount, payer: P, role });

function view(extra: Partial<ProgramView> = {}): ProgramView {
  return {
    start: 1000, end: 1900, minGap: 120,
    timelines: [
      { address: A, activated: true, marks: [mark(1n, 1022, "first"), mark(3n, 1061, "extra"), mark(4n, 1166, "activation")], paidCount: 3, extraCount: 1, hiddenExtras: 0 },
      { address: B, activated: true, marks: [mark(2n, 1040, "first"), mark(5n, 1188, "activation")], paidCount: 2, extraCount: 0, hiddenExtras: 0 },
      { address: C, activated: false, marks: [], paidCount: 0, extraCount: 0, hiddenExtras: 0 },
    ],
    history: { status: "ready" },
    program: { terms: { minAmount: 10_000n, threshold1: 2, threshold2: 3 } },
    ...extra,
  } as unknown as ProgramView;
}

describe("web/lib/sequencer: where the lights go", () => {
  it("cuts a short rehearsal into steps about half an interval wide", () => {
    expect(stepCount(900, 120)).to.equal(15);
  });

  it("keeps the grid between ten and sixteen steps however the window and interval compare", () => {
    expect(stepCount(30 * 86400, 3600)).to.equal(16); // a month with an hourly interval would be 1,440 steps
    expect(stepCount(30 * 86400, 7 * 86400)).to.equal(10); // a weekly interval on a month is 9 steps, below the floor
    expect(stepCount(0, 120)).to.equal(10);
    expect(stepCount(900, 0)).to.equal(16);
  });

  it("puts the start on the first pad, the end on the last one, and splits the window evenly", () => {
    expect(stepOf(1000, 1000, 1900, 15)).to.equal(0);
    expect(stepOf(1059, 1000, 1900, 15)).to.equal(0);
    expect(stepOf(1060, 1000, 1900, 15)).to.equal(1);
    expect(stepOf(1900, 1000, 1900, 15)).to.equal(14);
    expect(stepOf(999, 1000, 1900, 15)).to.equal(0); // clamped, never a negative index
    expect(stepOf(5000, 1000, 1900, 15)).to.equal(14);
  });

  it("measures moments as a fraction of the window", () => {
    expect(fractionOf(1450, 1000, 1900)).to.equal(0.5);
    expect(fractionOf(0, 1000, 1900)).to.equal(0);
    expect(fractionOf(9999, 1000, 1900)).to.equal(1);
  });

  it("draws the chain's own roles when no other policy is asked about", () => {
    const v = view();
    const leds = ledsFor(v.timelines[0], v, 15);
    expect(leds.map((l) => l.kind)).to.deep.equal(["first", "extra", "go"]);
    expect(leds.map((l) => l.step)).to.deep.equal([0, 1, 2]);
    expect(ledsFor(v.timelines[2], v, 15)).to.deep.equal([]);
  });

  it("draws the same lights under the real rules, so turning a knob back to the real value changes nothing", () => {
    const v = view();
    for (const t of v.timelines) {
      const real = ledsFor(t, v, 15).map((l) => [l.invoiceId, l.kind]);
      const again = ledsFor(t, v, 15, { minGap: 120, minAmount: 10_000n }).map((l) => [l.invoiceId, l.kind]);
      expect(again).to.deep.equal(real);
    }
  });

  it("a shorter interval turns the payment that came too soon into the activating one", () => {
    const v = view();
    const kinds = ledsFor(v.timelines[0], v, 15, { minGap: 30, minAmount: 10_000n }).map((l) => [l.invoiceId, l.kind]);
    expect(kinds).to.deep.equal([[1n, "first"], [3n, "go"], [4n, "extra"]]);
  });

  it("a longer interval that one wallet just misses leaves that wallet without an activating payment", () => {
    const v = view();
    // wallet A's two payments are 144 s apart, wallet B's 148 s
    const a = ledsFor(v.timelines[0], v, 15, { minGap: 145, minAmount: 10_000n }).map((l) => l.kind);
    const b = ledsFor(v.timelines[1], v, 15, { minGap: 145, minAmount: 10_000n }).map((l) => l.kind);
    expect(a).to.not.include("go");
    expect(b).to.include("go");
  });

  it("under a higher minimum the smaller payments are left out, because they could not have been invoiced", () => {
    const v = view();
    expect(ledsFor(v.timelines[0], v, 15, { minGap: 120, minAmount: 20_000n })).to.deep.equal([]);
  });

  it("finds the end of a wallet's repeat interval and the time between its two payments", () => {
    const v = view();
    const leds = ledsFor(v.timelines[0], v, 15);
    expect(gateFor(leds, 120)).to.deep.equal({ from: 1022, to: 1142 });
    expect(spanOf(leds)?.seconds).to.equal(144);
    expect(gateFor([], 120)).to.equal(undefined);
    expect(spanOf(ledsFor(v.timelines[2], v, 15))).to.equal(undefined);
  });
});

describe("web/lib/sequencer: the values the knobs stop at", () => {
  it("offers the real interval, fractions and multiples of it, and the first interval each activating payment just misses", () => {
    expect(intervalLadder(view())).to.deep.equal([30, 60, 120, 145, 149, 240, 480]);
  });

  it("always keeps the real interval and stays sorted, even when there are more stops than the knob can have", () => {
    const timelines = Array.from({ length: 12 }, (_, i) => ({
      address: A, activated: true, paidCount: 2, extraCount: 0, hiddenExtras: 0,
      marks: [mark(BigInt(2 * i + 1), 1010, "first"), mark(BigInt(2 * i + 2), 1010 + 130 + i * 7, "activation")],
    }));
    const ladder = intervalLadder(view({ timelines } as unknown as Partial<ProgramView>), 9);
    expect(ladder.length).to.be.at.most(9);
    expect(ladder).to.include(120);
    expect([...ladder].sort((a, b) => a - b)).to.deep.equal(ladder);
  });

  it("never offers an interval as long as the window", () => {
    expect(intervalLadder(view({ end: 1300 } as Partial<ProgramView>)).every((x) => x < 300)).to.equal(true);
  });

  it("offers the real minimum, half, double, five and ten times it", () => {
    expect(amountLadder(view())).to.deep.equal([5_000n, 10_000n, 20_000n, 50_000n, 100_000n]);
  });

  it("adds the amounts that were actually paid, so a stop can sit exactly on a payment", () => {
    const t = { address: A, activated: false, paidCount: 1, extraCount: 0, hiddenExtras: 0, marks: [mark(9n, 1100, "first", 30_000n)] };
    expect(amountLadder(view({ timelines: [t] } as unknown as Partial<ProgramView>))).to.include(30_000n);
  });

  it("writes an interval the way a display would", () => {
    expect(fmtKnobTime(120)).to.equal("02:00");
    expect(fmtKnobTime(144)).to.equal("02:24");
    expect(fmtKnobTime(30)).to.equal("00:30");
    expect(fmtKnobTime(3600)).to.equal("1 h");
    expect(fmtKnobTime(5400)).to.equal("1 h 30 m");
    expect(fmtKnobTime(86400)).to.equal("1 d");
    expect(fmtKnobTime(90000)).to.equal("1 d 1 h");
  });
});
