import { expect } from "chai";
import { exposure, ratio, REIMBURSEMENT_STEPS_BPS, sensitivity, warnings, type Terms } from "../web/lib/economics";

// Rewards accumulate: reaching tier 2 releases tier 1 and tier 2. The first version of the economic check compared each tier's reward with
// the gross volume for its own threshold only, which hid the cumulative and marginal exposure. These tests pin the corrected arithmetic,
// in exact integers, including the original default programme (minimum 0.5, tier 1 at 2 wallets for 5, tier 2 at 4 wallets for 20 QUSDC).

const U = (x: string) => BigInt(Math.round(Number(x) * 1e6)); // 6-decimal token units
const defaults: Terms = { minAmount: U("0.5"), threshold1: 2, amount1: U("5"), threshold2: 4, amount2: U("20") };

describe("web/lib/economics: reward exposure", () => {
  it("computes the gross volumes of the default programme", () => {
    const e = exposure(defaults);
    expect(e.valid).to.equal(true);
    expect(e.g1).to.equal(U("2"));              // 2 x 0.5 x 2
    expect(e.g2).to.equal(U("4"));              // 2 x 0.5 x 4
    expect(e.gIncremental).to.equal(U("2"));    // 2 x 0.5 x (4 - 2)
    expect(e.totalFunding).to.equal(U("25"));   // cumulative rewards
  });

  it("computes the three ratios of the default programme exactly", () => {
    const e = exposure(defaults);
    expect(e.tier1?.text).to.equal("2.5");       // 5 / 2
    expect(e.cumulative?.text).to.equal("6.25"); // 25 / 4
    expect(e.marginal?.text).to.equal("10");     // 20 / 2
    expect(e.cumulative).to.deep.include({ numerator: U("25"), denominator: U("4") });
  });

  it("is the cumulative and marginal ratio that differ from the per-tier one the old check showed", () => {
    const e = exposure(defaults);
    const perTier2 = ratio(defaults.amount2, e.g2)!; // what the old check compared: 20 / 4
    expect(perTier2.text).to.equal("5");
    expect(e.cumulative?.text).to.not.equal(perTier2.text);
    expect(e.marginal?.text).to.not.equal(perTier2.text);
  });

  it("uses integer arithmetic only: amounts too large for a double stay exact", () => {
    const big: Terms = { minAmount: 123_456_789_012_345n, threshold1: 7, amount1: 987_654_321_098_765_432n, threshold2: 50, amount2: 555_555_555_555_555_555n };
    const e = exposure(big);
    expect(e.g1).to.equal(2n * 123_456_789_012_345n * 7n);
    expect(e.g2).to.equal(2n * 123_456_789_012_345n * 50n);
    expect(e.gIncremental).to.equal(2n * 123_456_789_012_345n * 43n);
    expect(e.totalFunding).to.equal(987_654_321_098_765_432n + 555_555_555_555_555_555n);
  });

  it("rounds a ratio half up to two places and drops trailing zeros", () => {
    expect(ratio(1n, 3n)?.text).to.equal("0.33");
    expect(ratio(2n, 3n)?.text).to.equal("0.67");
    expect(ratio(1n, 8n)?.text).to.equal("0.13"); // 0.125 rounds up
    expect(ratio(10n, 4n)?.text).to.equal("2.5");
    expect(ratio(0n, 5n)?.text).to.equal("0");
  });

  it("refuses to divide by zero or by a negative number", () => {
    expect(ratio(5n, 0n)).to.equal(undefined);
    expect(ratio(5n, -1n)).to.equal(undefined);
    expect(ratio(-5n, 3n)).to.equal(undefined);
  });

  it("rejects invalid terms and gives no ratios for them", () => {
    for (const bad of [
      { ...defaults, minAmount: 0n },
      { ...defaults, threshold1: 0 },
      { ...defaults, threshold1: 1.5 },
      { ...defaults, threshold1: 4, threshold2: 4 },
      { ...defaults, threshold1: 5, threshold2: 3 },
      { ...defaults, amount1: 0n },
      { ...defaults, amount2: 0n },
      { ...defaults, threshold2: Number.NaN },
    ]) {
      const e = exposure(bad);
      expect(e.valid, JSON.stringify(Object.keys(bad))).to.equal(false);
      expect(e.problems.length).to.be.greaterThan(0);
      expect(e.tier1).to.equal(undefined);
      expect(e.cumulative).to.equal(undefined);
      expect(e.marginal).to.equal(undefined);
    }
  });

  it("is deterministic: the same terms always give the same answer", () => {
    expect(JSON.stringify(exposure(defaults), (_, v) => (typeof v === "bigint" ? v.toString() : v))).to.equal(
      JSON.stringify(exposure({ ...defaults }), (_, v) => (typeof v === "bigint" ? v.toString() : v)),
    );
  });
});

describe("web/lib/economics: hypothetical reimbursement sensitivity", () => {
  it("at 0% reimbursed it equals the plain ratios", () => {
    const [none] = sensitivity(defaults);
    expect(none.bps).to.equal(0);
    expect(none.tier1?.text).to.equal("2.5");
    expect(none.cumulative?.text).to.equal("6.25");
  });

  it("raises the reward per unit at stake as the assumed reimbursement grows", () => {
    const rows = sensitivity(defaults);
    expect(rows.map((r) => r.bps)).to.deep.equal([...REIMBURSEMENT_STEPS_BPS]);
    expect(rows[2].cumulative?.text).to.equal("12.5"); // half reimbursed: 25 / 2
    expect(rows[4].cumulative?.text).to.equal("62.5"); // 90% reimbursed: 25 / 0.4
  });

  it("gives no ratio when the whole volume is assumed reimbursed", () => {
    const [all] = sensitivity(defaults, [10_000]);
    expect(all.netVolume1).to.equal(0n);
    expect(all.tier1).to.equal(undefined);
  });
});

describe("web/lib/economics: observations", () => {
  it("states what the default programme's numbers say, and nothing about safety", () => {
    const w = warnings(defaults);
    const ids = w.map((x) => x.id);
    expect(ids).to.include.members(["tier1-over-volume", "cumulative-over-volume", "marginal-over-volume", "marginal-steeper"]);
    for (const x of w) expect(/\b(safe|secure|guarantee|fraud)\b/i.test(x.text), x.text).to.equal(false);
  });

  it("is quiet when each tier releases less than the volume that reaches it", () => {
    const calm: Terms = { minAmount: U("10"), threshold1: 3, amount1: U("20"), threshold2: 6, amount2: U("30") };
    expect(warnings(calm)).to.deep.equal([]);
  });

  it("says nothing for invalid terms", () => {
    expect(warnings({ ...defaults, threshold1: 9, threshold2: 3 })).to.deep.equal([]);
  });
});
