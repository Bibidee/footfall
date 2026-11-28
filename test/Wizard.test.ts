import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type { NameResolution } from "../web/lib/qieid";
import { EMPTY_ACKS, END_MARGIN_SECONDS, PRESETS, UINT128_MAX, acknowledged, checkBuilder, evaluate, initialDraft, presetFields, toLocalInput, wholeNumber, type Ctx, type Draft } from "../web/lib/wizard";
import type { Footfall, MockERC20 } from "../typechain-types";

// The wizard's verdicts mirror what Footfall.createProgram enforces. The pure tests pin each rule and its wording; the differential test at
// the end generates hundreds of programmes, asks the wizard model whether each is acceptable, and asks the real contract (on the
// in-process chain) the same question. They must agree, apart from the one margin the wizard adds on purpose (an end less than five minutes
// away).

const a = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const FUNDER = "0x1111111111111111111111111111111111111111";
const BUILDER = "0x2222222222222222222222222222222222222222";
const NOW = Date.UTC(2026, 10, 28, 12, 0, 0); // a Saturday, noon UTC
const ts = { checkedAt: 1, ms: 5 };
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ nowMs: NOW, funder: FUNDER, resolutions: new Map(), ...over });

/** A draft that is fine: a pilot with eight merchants. */
function good(over: Partial<Draft> = {}): Draft {
  return { ...initialDraft(), beneficiary: BUILDER, entries: Array.from({ length: 8 }, (_, i) => a(100 + i)), ...presetFields("pilot", NOW), ...over };
}

describe("web/lib/wizard: a complete programme", () => {
  it("the pilot preset is acceptable with a cohort of eight and opens the review without warnings", () => {
    const ev = evaluate(good(), ctx());
    expect(ev.issues).to.deep.equal([[], [], [], []]);
    expect(ev.waiting).to.equal(false);
    expect(ev.milestones.warnings).to.deep.equal([]);
    expect(ev.rehearsal).to.equal(false);
    expect(ev.requiredAcks).to.deep.equal(["terms", "consent", "collusion"]);
    expect(ev.call).to.not.equal(undefined);
  });

  it("the rehearsal preset is acceptable, flagged as a rehearsal, and needs that acknowledged", () => {
    const ev = evaluate(good({ ...presetFields("rehearsal", NOW), entries: [a(1), a(2), a(3)] }), ctx());
    expect(ev.issues).to.deep.equal([[], [], [], []]);
    expect(ev.rehearsal).to.equal(true);
    expect(ev.milestones.warnings).to.deep.equal([]);
    expect(ev.requiredAcks).to.include("rehearsal");
  });

  it("builds the exact call the contract would receive, in token base units", () => {
    const ev = evaluate(good(), ctx());
    const call = ev.call!;
    const start = Math.floor(new Date(good().start).getTime() / 1000);
    expect(call.policy).to.deep.equal({ beneficiary: BUILDER, start: BigInt(start), end: BigInt(start + 14 * 86400), minGap: 86_400n, minAmount: 5_000_000n });
    expect(call.tiers).to.deep.equal([{ threshold: 3, amount: 10_000_000n }, { threshold: 6, amount: 20_000_000n }]);
    expect(call.total).to.equal(30_000_000n);
    expect(call.roster.map((x) => x.toLowerCase())).to.deep.equal(Array.from({ length: 8 }, (_, i) => a(100 + i)));
  });

  it("has no call until every stage is complete", () => {
    expect(evaluate(good({ beneficiary: "" }), ctx()).call).to.equal(undefined);
    expect(evaluate(good({ entries: [a(1), a(2)] }), ctx()).call).to.equal(undefined);
    expect(evaluate(good({ minAmt: "" }), ctx()).call).to.equal(undefined);
    expect(evaluate(good({ t2: "9" }), ctx()).call).to.equal(undefined);
  });

  it("every preset's numbers stay inside the contract's own limits and are editable", () => {
    for (const p of PRESETS) {
      const f = presetFields(p.id, NOW);
      expect(f.start < f.end).to.equal(true);
      expect(Number(f.t1) < Number(f.t2)).to.equal(true);
    }
  });
});

describe("web/lib/wizard: stage 1, the builder", () => {
  it("is empty until something is typed", () => {
    expect(checkBuilder("  ", FUNDER, new Map()).status).to.equal("empty");
    expect(evaluate(good({ beneficiary: "" }), ctx()).issues[0]).to.have.length(1);
  });

  it("refuses the funder, the zero address, a typo in the checksum and text that is not an address", () => {
    expect(checkBuilder(FUNDER, FUNDER, new Map())).to.deep.include({ status: "invalid", kind: "funder" });
    expect(checkBuilder(FUNDER.toUpperCase().replace("0X", "0x"), FUNDER, new Map())).to.deep.include({ kind: "funder" });
    expect(checkBuilder("0x0000000000000000000000000000000000000000", FUNDER, new Map())).to.deep.include({ kind: "zero" });
    expect(checkBuilder("0xfb6916095ca1df60bB79Ce92cE3Ea74c37c5d359", FUNDER, new Map())).to.deep.include({ kind: "checksum" });
    expect(checkBuilder("builder", FUNDER, new Map())).to.deep.include({ kind: "format" });
    expect(checkBuilder("Bad Name.qie", FUNDER, new Map())).to.deep.include({ kind: "name" });
  });

  it("accepts any address when no wallet is connected yet, and checks the funder once one is", () => {
    expect(checkBuilder(BUILDER, undefined, new Map()).status).to.equal("ok");
    expect(checkBuilder(BUILDER, BUILDER, new Map())).to.deep.include({ kind: "funder" });
  });

  it("resolves a QIE ID through the answers it is given", () => {
    const res = new Map<string, NameResolution>([["builder.qie", { status: "resolved", name: "builder.qie", address: BUILDER, reverse: { kind: "same" }, ...ts }]]);
    expect(checkBuilder("builder.qie", FUNDER, new Map())).to.deep.equal({ status: "pending", name: "builder.qie" });
    expect(checkBuilder("Builder.QIE", FUNDER, res)).to.deep.include({ status: "ok", name: "builder.qie" });
    const none = new Map<string, NameResolution>([["x.qie", { status: "unregistered", name: "x.qie", reason: "none", ...ts }]]);
    expect(checkBuilder("x.qie", FUNDER, none)).to.deep.include({ kind: "unregistered" });
    const down = new Map<string, NameResolution>([["x.qie", { status: "unavailable", name: "x.qie", reason: "The QIE ID service did not answer.", ...ts }]]);
    expect(checkBuilder("x.qie", FUNDER, down)).to.deep.include({ kind: "unavailable" });
  });

  it("waits, rather than failing, while a QIE ID lookup is running", () => {
    const ev = evaluate(good({ beneficiary: "late.qie" }), ctx());
    expect(ev.waiting).to.equal(true);
    expect(ev.issues[0]).to.deep.equal([]);
    expect(ev.call).to.equal(undefined);
  });

  it("keeps the builder out of the cohort", () => {
    const ev = evaluate(good({ entries: [BUILDER, a(1), a(2), a(3)] }), ctx());
    expect(ev.cohort.lines[0].status).to.deep.include({ kind: "excluded", role: "builder" });
    expect(ev.issues[1].join(" ")).to.match(/Fix or remove 1 entry/);
  });
});

describe("web/lib/wizard: stage 2, the cohort size", () => {
  it("needs between 3 and 50 wallets and says which side it is on", () => {
    expect(evaluate(good({ entries: [] }), ctx()).issues[1][0]).to.match(/Add the merchant wallets/);
    expect(evaluate(good({ entries: [a(1), a(2)] }), ctx()).issues[1][0]).to.match(/at least 3.*You have 2/);
    expect(evaluate(good({ entries: [a(1), a(2), a(3)], t1: "1", t2: "2" }), ctx()).issues[1]).to.deep.equal([]);
    expect(evaluate(good({ entries: Array.from({ length: 51 }, (_, i) => a(i + 1)), t2: "6" }), ctx()).issues[1][0]).to.match(/at most 50.*You have 51/);
    expect(evaluate(good({ entries: Array.from({ length: 50 }, (_, i) => a(i + 1)) }), ctx()).issues[1]).to.deep.equal([]);
  });
});

describe("web/lib/wizard: stage 3, activation conditions", () => {
  const field = (over: Partial<Draft>) => evaluate(good(over), ctx()).conditions.fieldErrors;

  it("needs a positive minimum with at most six decimals that fits the contract's integer", () => {
    expect(field({ minAmt: "" }).minAmt).to.match(/at most 6 decimals/);
    expect(field({ minAmt: "0" }).minAmt).to.match(/above zero/);
    expect(field({ minAmt: "0.0000001" }).minAmt).to.match(/at most 6 decimals/);
    expect(field({ minAmt: "-1" }).minAmt).to.match(/at most 6 decimals/);
    expect(field({ minAmt: "1e3" }).minAmt).to.match(/at most 6 decimals/);
    expect(field({ minAmt: "0.000001" }).minAmt).to.equal(undefined);
    expect(field({ minAmt: "340282366920938463463374607431768.211455" }).minAmt).to.equal(undefined);
    expect(field({ minAmt: "340282366920938463463374607431768.211456" }).minAmt).to.match(/larger than the contract/);
    expect(UINT128_MAX).to.equal(340282366920938463463374607431768211455n);
  });

  it("needs an end after the start and ahead of the chain's clock by a margin", () => {
    const at = (offsetMs: number) => toLocalInput(NOW + offsetMs);
    expect(field({ start: at(0), end: at(-3_600_000) }).end).to.match(/after the start/);
    expect(field({ start: at(-7_200_000), end: at(-3_600_000) }).end).to.match(/already in the past/);
    expect(field({ start: at(0), end: at((END_MARGIN_SECONDS - 60) * 1000) }).end).to.match(/at least 5 minutes/);
    expect(field({ start: at(0), end: at((END_MARGIN_SECONDS + 60) * 1000), gapN: "1", gapUnit: "minutes" }).end).to.equal(undefined);
    expect(field({ start: "", end: "" })).to.include.keys("start", "end");
  });

  it("allows a start in the past, as the contract does, and an invoice window that has already opened", () => {
    expect(field({ start: toLocalInput(NOW - 5 * 86_400_000) }).start).to.equal(undefined);
  });

  it("needs a repeat interval above zero, in whole seconds, shorter than the window", () => {
    expect(field({ gapN: "0" }).gap).to.match(/above zero/);
    expect(field({ gapN: "-1" }).gap).to.match(/above zero/);
    expect(field({ gapN: "abc" }).gap).to.match(/above zero/);
    expect(field({ gapN: "1.3333333", gapUnit: "hours" }).gap).to.match(/above zero/); // more than 6 decimals is not a number the form takes
    expect(field({ gapN: "1.333333", gapUnit: "hours" }).gap).to.match(/whole number of seconds/);
    expect(field({ gapN: "90", gapUnit: "minutes" }).gap).to.equal(undefined);
    expect(field({ gapN: "14", gapUnit: "days" }).gap).to.match(/shorter than the programme window/); // equal to the 14-day window: the contract's InvalidGap
    expect(field({ gapN: "13", gapUnit: "days" }).gap).to.equal(undefined);
    expect(field({ gapN: "1.5", gapUnit: "hours" }).gap).to.equal(undefined);
  });

  it("calls an interval under a day a rehearsal", () => {
    expect(evaluate(good({ gapN: "23", gapUnit: "hours" }), ctx()).rehearsal).to.equal(true);
    expect(evaluate(good({ gapN: "24", gapUnit: "hours" }), ctx()).rehearsal).to.equal(false);
    expect(evaluate(good({ gapN: "1", gapUnit: "days" }), ctx()).rehearsal).to.equal(false);
  });
});

describe("web/lib/wizard: stage 4, milestones", () => {
  const field = (over: Partial<Draft>) => evaluate(good(over), ctx()).milestones.fieldErrors;

  it("needs rising whole-number thresholds inside the cohort", () => {
    expect(field({ t1: "0" }).t1).to.match(/at least 1/);
    expect(field({ t1: "2.5" }).t1).to.match(/whole number/);
    expect(field({ t1: "-1" }).t1).to.match(/whole number/);
    expect(field({ t1: "6", t2: "6" }).t2).to.match(/more activated wallets/);
    expect(field({ t1: "7", t2: "6" }).t2).to.match(/more activated wallets/);
    expect(field({ t2: "9" }).t2).to.match(/cohort has 8/);
    expect(field({ t2: "8" }).t2).to.equal(undefined);
  });

  it("needs positive rewards the contract can store", () => {
    expect(field({ a1: "0" }).a1).to.match(/above zero/);
    expect(field({ a2: "" }).a2).to.match(/at most 6 decimals/);
    expect(field({ a2: "340282366920938463463374607431768.211456" }).a2).to.match(/larger than the contract/);
  });

  it("reports the exposure of the terms it accepts", () => {
    const m = evaluate(good({ minAmt: "0.5", t1: "2", a1: "5", t2: "4", a2: "20", gapN: "24" }), ctx()).milestones;
    expect(m.exposure?.tier1?.text).to.equal("2.5");
    expect(m.exposure?.cumulative?.text).to.equal("6.25");
    expect(m.exposure?.marginal?.text).to.equal("10");
    expect(m.warnings.length).to.be.greaterThan(0);
  });

  it("requires the exposure acknowledgement exactly when there are exposure warnings", () => {
    expect(evaluate(good({ minAmt: "0.5", t1: "2", a1: "5", t2: "4", a2: "20" }), ctx()).requiredAcks).to.include("exposure");
    expect(evaluate(good(), ctx()).requiredAcks).to.not.include("exposure");
  });

  it("gives no exposure for numbers it will not accept", () => {
    expect(evaluate(good({ t1: "0" }), ctx()).milestones.exposure).to.equal(undefined);
  });
});

describe("web/lib/wizard: acknowledgements and small helpers", () => {
  it("is acknowledged only when every required box is ticked", () => {
    const ev = evaluate(good({ gapN: "2", gapUnit: "minutes", ...{} }), ctx());
    expect(ev.requiredAcks).to.include("rehearsal");
    expect(acknowledged(ev, EMPTY_ACKS)).to.equal(false);
    expect(acknowledged(ev, { ...EMPTY_ACKS, terms: true, consent: true, collusion: true })).to.equal(false);
    expect(acknowledged(ev, { terms: true, consent: true, collusion: true, rehearsal: true, exposure: false })).to.equal(true);
  });

  it("reads whole numbers strictly", () => {
    expect(wholeNumber("12")).to.equal(12);
    expect(wholeNumber(" 7 ")).to.equal(7);
    for (const bad of ["", "1.5", "-1", "1e3", "abc", "1234567890", " "]) expect(Number.isNaN(wholeNumber(bad)), JSON.stringify(bad)).to.equal(true);
  });

  it("starts from a pilot draft with no times, so server and browser render the same page", () => {
    const d = initialDraft();
    expect(d.preset).to.equal("pilot");
    expect(d.start).to.equal("");
    expect(d.end).to.equal("");
    expect(d.entries).to.deep.equal([]);
  });
});

// ------------------------------------------------------------------------------------------------------ differential

/** A small deterministic generator, so a failure can be reproduced from its index. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

describe("web/lib/wizard: agrees with the contract on what createProgram accepts", function () {
  this.timeout(280_000);
  let ff: Footfall;
  let token: MockERC20;
  let funder: string;
  let signers: string[];

  before(async () => {
    const s = await ethers.getSigners();
    signers = s.map((x) => x.address);
    funder = signers[0];
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    await token.mint(funder, 10n ** 18n);
    await token.approve(await ff.getAddress(), ethers.MaxUint256);
  });

  it("gives the same verdict as the contract for 400 generated programmes", async () => {
    const chainNowSec = await time.latest();
    const nowMs = chainNowSec * 1000;
    const r = rng(20261128);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
    const between = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    const stats = { accepted: 0, rejected: 0, margin: 0 };
    const mismatches: string[] = [];

    for (let i = 0; i < 400; i++) {
      // Six in ten programmes start out acceptable and then have each field spoiled with a small probability; the rest are drawn from a
      // hostile pool. Both kinds are needed: the first reaches the contract's success path, the second its every refusal.
      const mostlyValid = r() < 0.6;
      const spoil = (p: number) => !mostlyValid || r() < p;

      const n = spoil(0.15) ? pick([0, 1, 2, 3, 4, 5, 6, 8, 10, 20, 49, 50, 51, 53]) : between(6, 50);
      const builder = spoil(0.08) && r() < 0.5 ? (r() < 0.5 ? funder : "0x0000000000000000000000000000000000000000") : signers[1];
      const roster: string[] = Array.from({ length: n }, (_, k) => a(1000 + i * 100 + k));
      if (n > 0 && spoil(0.06)) roster[between(0, n - 1)] = funder;
      if (n > 0 && spoil(0.06)) roster[between(0, n - 1)] = builder === "0x0000000000000000000000000000000000000000" ? signers[2] : builder;
      if (n > 1 && spoil(0.06)) roster[n - 1] = roster[0];
      if (n > 0 && spoil(0.04)) roster[between(0, n - 1)] = "0x0000000000000000000000000000000000000000";

      const startMs = Math.floor((nowMs + between(-60, 120) * 60_000) / 60_000) * 60_000;
      // Avoid the five minutes either side of "now" for the end: there the wizard is stricter on purpose (margin) or the clocks' drift matters.
      const endOffsetMin = spoil(0.12) ? pick([-30, -10, -2, 10, 30]) : pick([60, 24 * 60, 7 * 24 * 60, 14 * 24 * 60]);
      const endMs = Math.floor((nowMs + endOffsetMin * 60_000) / 60_000) * 60_000;
      const [gapN, gapUnit] = spoil(0.12) ? pick([[0, "minutes"], [400, "days"], [14, "days"], [1, "days"], [2, "minutes"]] as const) : pick([[2, "minutes"], [30, "minutes"], [90, "minutes"], [1, "hours"], [24, "hours"], [48, "hours"], [1, "days"]] as const);
      const minAmt = spoil(0.08) ? "0" : pick(["0.01", "0.5", "5", "100"]);
      const t1 = spoil(0.1) ? pick([0, 1, 2, 3, 4, 6]) : pick([1, 2, 3]);
      const t2 = spoil(0.1) ? pick([1, 2, 3, 4, 6, 8, 50, 51]) : pick([4, 5, 6]);
      const a1 = spoil(0.06) ? "0" : pick(["0.2", "5", "10"]);
      const a2 = spoil(0.06) ? "0" : pick(["0.3", "20", "100"]);

      const draft: Draft = { ...initialDraft(), beneficiary: builder, entries: roster, start: toLocalInput(startMs), end: toLocalInput(endMs), gapN: String(gapN), gapUnit: gapUnit as Draft["gapUnit"], minAmt, t1: String(t1), a1, t2: String(t2), a2 };
      const ev = evaluate(draft, { nowMs, funder, resolutions: new Map() });

      // The same programme as the contract sees it, from the very numbers the wizard parsed from the same strings.
      const start = Math.floor(new Date(draft.start).getTime() / 1000);
      const end = Math.floor(new Date(draft.end).getTime() / 1000);
      const unit = { minutes: 60, hours: 3600, days: 86400 }[gapUnit as "minutes" | "hours" | "days"];
      const toUnits = (s: string) => BigInt(Math.round(Number(s) * 1e6));
      let accepts: boolean;
      try {
        await ff.createProgram.staticCall(
          { beneficiary: builder, start, end, minGap: gapN * unit, minAmount: toUnits(minAmt) },
          roster,
          [{ threshold: t1, amount: toUnits(a1) }, { threshold: t2, amount: toUnits(a2) }],
        );
        accepts = true;
      } catch {
        accepts = false;
      }

      const says = ev.call !== undefined;
      const onlyMargin = !says && accepts && ev.issues.flat().length === 1 && /at least 5 minutes/.test(ev.issues.flat()[0]);
      if (onlyMargin) { stats.margin++; continue; }
      if (says !== accepts) mismatches.push(`#${i}: wizard ${says ? "accepts" : "refuses"}, contract ${accepts ? "accepts" : "refuses"} :: ${JSON.stringify({ n, builder: builder === funder ? "funder" : builder.slice(0, 6), endOffsetMin, gapN, gapUnit, minAmt, t1, t2, a1, a2 })} :: ${ev.issues.flat().join(" | ")}`);
      if (accepts) stats.accepted++; else stats.rejected++;
    }
    expect(mismatches, mismatches.slice(0, 5).join("\n")).to.deep.equal([]);
    // The generator must actually exercise both outcomes, or the comparison proves nothing.
    expect(stats.accepted).to.be.greaterThan(40);
    expect(stats.rejected).to.be.greaterThan(100);
    console.log(`      compared 400 programmes: ${stats.accepted} accepted, ${stats.rejected} refused by both; ${stats.margin} fell in the wizard's 5-minute margin`);
  });
});
