import { expect } from "chai";
import { buildReplay, scheduleMs, stateAt } from "../web/lib/replay";
import type { ProgramView } from "../web/lib/data";

// The landing page plays a programme's recorded history one moment at a time. These tests pin what the replay may show: only
// moments the chain recorded, in order, with money that adds up and a last step that equals the contract's own figures.

const A = "0x00000000000000000000000000000000000000a1" as const;
const B = "0x00000000000000000000000000000000000000b2" as const;
const C = "0x00000000000000000000000000000000000000c3" as const;
const mark = (invoiceId: bigint, at: number, role: "first" | "activation" | "extra") => ({ invoiceId, at, amount: 10_000n, payer: C, role });

/** Programme #1 as it ran: two wallets activate, tier 1 is earned and claimed, tier 2 is never earned and is refunded after the end. */
function view(over: Partial<ProgramView> = {}): ProgramView {
  const v = {
    id: 1n,
    start: 1000, end: 1900, minGap: 120, chainNow: 2000,
    timelines: [
      { address: A, activated: true, marks: [mark(1n, 1010, "first"), mark(5n, 1015, "extra"), mark(3n, 1150, "activation")], paidCount: 3, extraCount: 1, hiddenExtras: 0 },
      { address: B, activated: true, marks: [mark(2n, 1012, "first"), mark(4n, 1160, "activation")], paidCount: 2, extraCount: 0, hiddenExtras: 0 },
      { address: C, activated: false, marks: [], paidCount: 0, extraCount: 0, hiddenExtras: 0 },
    ],
    tiers: [2, 3] as [number, number],
    tierEarnedAt: [1160, undefined] as [number | undefined, number | undefined],
    events: [
      { name: "Claimed", tx: "0x1", block: 10n, logIndex: 0, time: 1165, args: { tier: 1 } },
      { name: "Refunded", tx: "0x2", block: 11n, logIndex: 0, time: 1905, args: { tier: 2 } },
    ],
    escrow: { deposited: 500_000n, earned: 0n, locked: 0n, claimed: 200_000n, refunded: 300_000n, remaining: 0n },
    program: { terms: { amount1: 200_000n, amount2: 300_000n } },
    ...over,
  };
  return v as unknown as ProgramView;
}

describe("web/lib/replay: a programme's recorded history, one moment at a time", () => {
  it("lists payments, tiers, claims and refunds in the order they happened, marks before the tier they caused", () => {
    const ev = buildReplay(view());
    expect(ev.map((e) => `${e.kind}@${e.at}`)).to.deep.equal([
      "mark@1010", "mark@1012", "mark@1015", "mark@1150", "mark@1160", "tier@1160", "claim@1165", "refund@1905",
    ]);
  });

  it("takes claim and refund times from their events, and from the state they left when history is not loaded", () => {
    const withHistory = buildReplay(view());
    expect(withHistory.find((e) => e.kind === "claim")?.at).to.equal(1165);
    expect(withHistory.find((e) => e.kind === "refund")?.at).to.equal(1905);
    const noHistory = buildReplay(view({ events: [] }));
    expect(noHistory.find((e) => e.kind === "claim")?.at).to.equal(1160); // when the tier was earned
    expect(noHistory.find((e) => e.kind === "refund")?.at).to.equal(1900); // the programme's end
  });

  it("invents no moments: a tier that was never earned, claimed or refunded adds nothing", () => {
    const ev = buildReplay(view({ tiers: [0, 0], tierEarnedAt: [undefined, undefined], events: [] }));
    expect(ev.every((e) => e.kind === "mark")).to.equal(true);
  });

  it("starts as a funded programme with nothing happened, all of the deposit locked", () => {
    const v = view(); const ev = buildReplay(v);
    const s0 = stateAt(v, ev, 0);
    expect(s0.shown.size).to.equal(0);
    expect(s0.activated.size).to.equal(0);
    expect(s0.playhead).to.equal(v.start);
    expect(s0.money).to.deep.equal({ deposited: 500_000n, locked: 500_000n, earned: 0n, paid: 0n, returned: 0n });
    expect(stateAt(v, ev, -1).money.deposited).to.equal(0n); // before the programme existed
  });

  it("counts a wallet as activated only once its activating payment has been revealed", () => {
    const v = view(); const ev = buildReplay(v);
    const before = stateAt(v, ev, 3); // 1010, 1012, 1015 revealed
    expect(before.paid.size).to.equal(2);
    expect(before.activated.size).to.equal(0);
    expect(stateAt(v, ev, 4).activated.size).to.equal(1);
    expect(stateAt(v, ev, 5).activated.size).to.equal(2);
  });

  it("moves money from locked to earned to paid to returned, and the parts always add up to the deposit", () => {
    const v = view(); const ev = buildReplay(v);
    const sum = (m: { locked: bigint; earned: bigint; paid: bigint; returned: bigint }) => m.locked + m.earned + m.paid + m.returned;
    for (let step = 0; step <= ev.length; step++) expect(sum(stateAt(v, ev, step).money), `step ${step}`).to.equal(500_000n);
    expect(stateAt(v, ev, 6).money).to.deep.include({ earned: 200_000n, locked: 300_000n, paid: 0n }); // tier 1 earned, not yet claimed
    expect(stateAt(v, ev, 7).money).to.deep.include({ earned: 0n, paid: 200_000n, locked: 300_000n });  // claimed
  });

  it("ends on the contract's own figures, whatever the fold of events would give", () => {
    const v = view({ escrow: { deposited: 500_000n, earned: 0n, locked: 0n, claimed: 200_000n, refunded: 300_000n, remaining: 0n } });
    const ev = buildReplay(v);
    const last = stateAt(v, ev, ev.length);
    expect(last.money).to.deep.equal({ deposited: 500_000n, locked: 0n, earned: 0n, paid: 200_000n, returned: 300_000n });
    expect(last.playhead).to.equal(v.end); // the programme ended, so the replay ends at its end
    expect(stateAt(v, ev, 999).step).to.equal(ev.length); // out of range is clamped, never an invented step
  });

  it("paces the replay: every moment gets a readable pause, quiet stretches are fast-forwarded, a fifteen minute programme plays in under twelve seconds", () => {
    const v = view(); const ev = buildReplay(v);
    const d = scheduleMs(v, ev);
    expect(d).to.have.length(ev.length);
    for (const x of d) { expect(x).to.be.at.least(500); expect(x).to.be.at.most(2900); }
    expect(d.reduce((a, b) => a + b, 0)).to.be.below(12_000);
    // the long wait for the programme to end (about 12 minutes) is the longest pause, but nowhere near real time
    expect(d[d.length - 1]).to.be.above(d[0]);
    expect(d[d.length - 1]).to.be.below(3000);
  });
});
