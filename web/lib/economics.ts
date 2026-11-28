/**
 * Economic exposure of a programme's reward terms, in exact integer arithmetic (token base units, bigint). No floating point is
 * used for any amount or ratio.
 *
 * Definitions, with m the minimum invoice amount, T1 and T2 the activation thresholds, R1 and R2 the rewards:
 *   G1             = 2 m T1             gross qualifying payment volume needed for tier 1 (each activated wallet needs two paid invoices)
 *   G2             = 2 m T2             cumulative gross volume needed for tier 2
 *   Gincremental   = 2 m (T2 - T1)      the extra volume from tier 1 to tier 2
 *   tier 1 ratio   = R1 / G1
 *   cumulative     = (R1 + R2) / G2     rewards accumulate: reaching tier 2 releases both
 *   marginal       = R2 / Gincremental  what the step from tier 1 to tier 2 adds
 *
 * What these numbers are NOT: the gross volume is not the irreversible cost of manipulating a programme. Merchants and payers may
 * collude, money can be reimbursed or round-tripped, the same capital can be reused, and gas and operating costs differ. A low ratio is
 * not a guarantee of safety and a high one is not proof of fraud. They show how much reward each unit of qualifying volume releases.
 */

export type Terms = { minAmount: bigint; threshold1: number; amount1: bigint; threshold2: number; amount2: bigint };

/** An exact fraction with its decimal rendering (rounded half up to `places`, trailing zeros removed). */
export type Ratio = { numerator: bigint; denominator: bigint; text: string };

export function ratio(numerator: bigint, denominator: bigint, places = 2): Ratio | undefined {
  if (denominator <= 0n || numerator < 0n) return undefined;
  const scale = 10n ** BigInt(places);
  const scaled = (numerator * scale * 2n + denominator) / (2n * denominator); // round half up
  const whole = scaled / scale;
  const frac = (scaled % scale).toString().padStart(places, "0").replace(/0+$/, "");
  return { numerator, denominator, text: frac ? `${whole}.${frac}` : whole.toString() };
}

export type Exposure = {
  valid: boolean;
  problems: string[];
  /** R1 + R2: what the funder deposits. */
  totalFunding: bigint;
  g1: bigint; g2: bigint; gIncremental: bigint;
  tier1: Ratio | undefined;
  cumulative: Ratio | undefined;
  marginal: Ratio | undefined;
};

const isCount = (n: number) => Number.isInteger(n) && n >= 1 && n <= 4_294_967_295;

export function exposure(t: Terms): Exposure {
  const problems: string[] = [];
  if (t.minAmount <= 0n) problems.push("The minimum invoice amount must be positive.");
  if (!isCount(t.threshold1) || !isCount(t.threshold2)) problems.push("Both activation thresholds must be whole numbers of at least 1.");
  else if (t.threshold1 >= t.threshold2) problems.push("Tier 2 must need more activated wallets than tier 1.");
  if (t.amount1 <= 0n || t.amount2 <= 0n) problems.push("Both rewards must be positive.");
  const ok = problems.length === 0;
  const m = t.minAmount > 0n ? t.minAmount : 0n;
  const T1 = isCount(t.threshold1) ? BigInt(t.threshold1) : 0n;
  const T2 = isCount(t.threshold2) ? BigInt(t.threshold2) : 0n;
  const g1 = 2n * m * T1;
  const g2 = 2n * m * T2;
  const gIncremental = T2 > T1 ? 2n * m * (T2 - T1) : 0n;
  const r1 = t.amount1 > 0n ? t.amount1 : 0n;
  const r2 = t.amount2 > 0n ? t.amount2 : 0n;
  return {
    valid: ok,
    problems,
    totalFunding: r1 + r2,
    g1, g2, gIncremental,
    tier1: ok ? ratio(r1, g1) : undefined,
    cumulative: ok ? ratio(r1 + r2, g2) : undefined,
    marginal: ok ? ratio(r2, gIncremental) : undefined,
  };
}

/** Basis points of the gross volume assumed to be reimbursed. Every row below is a HYPOTHESIS, never a detection. */
export const REIMBURSEMENT_STEPS_BPS = [0, 2500, 5000, 7500, 9000] as const;

export type Sensitivity = { bps: number; netVolume1: bigint; netVolume2: bigint; tier1: Ratio | undefined; cumulative: Ratio | undefined };

/**
 * If a share of the gross qualifying volume were reimbursed outside the chain, the volume that is genuinely at stake falls to
 * (1 - share) of it, and the reward per unit at stake rises. A hypothetical sensitivity, labelled as such wherever it is shown;
 * Footfall has no evidence of any reimbursement unless the integrity view cites a transaction.
 */
export function sensitivity(t: Terms, bpsList: readonly number[] = REIMBURSEMENT_STEPS_BPS): Sensitivity[] {
  const e = exposure(t);
  return bpsList.map((bps) => {
    const keep = BigInt(Math.max(0, 10_000 - bps));
    const netVolume1 = (e.g1 * keep) / 10_000n;
    const netVolume2 = (e.g2 * keep) / 10_000n;
    return {
      bps, netVolume1, netVolume2,
      tier1: e.valid ? ratio(t.amount1, netVolume1) : undefined,
      cumulative: e.valid ? ratio(t.amount1 + t.amount2, netVolume2) : undefined,
    };
  });
}

export type Warning = { id: string; text: string };

/**
 * Plain-language observations on the terms. Each one states what the numbers say and stops there: none says a programme is safe or
 * that it will be manipulated. `ratio > 1` means a tier releases more reward than the gross volume that reaches it.
 */
export function warnings(t: Terms): Warning[] {
  const e = exposure(t);
  if (!e.valid) return [];
  const out: Warning[] = [];
  const over = (r: Ratio | undefined) => !!r && r.numerator > r.denominator;
  if (over(e.tier1)) out.push({ id: "tier1-over-volume", text: `Tier 1 releases ${e.tier1!.text} times the gross payment volume that reaches it. A cohort that also controls the payers could move that volume among its own wallets and receive the reward.` });
  if (over(e.cumulative)) out.push({ id: "cumulative-over-volume", text: `Reaching tier 2 releases ${e.cumulative!.text} times the cumulative gross volume that reaches it, because the rewards add up.` });
  if (over(e.marginal)) out.push({ id: "marginal-over-volume", text: `The step from tier 1 to tier 2 adds ${e.marginal!.text} times the extra volume it needs.` });
  if (e.marginal && e.tier1 && e.marginal.numerator * e.tier1.denominator > e.tier1.numerator * e.marginal.denominator * 2n) {
    out.push({ id: "marginal-steeper", text: "Tier 2 pays at more than twice the per-volume rate of tier 1, so the incentive to push the last few wallets is stronger than the first." });
  }
  if (t.minAmount > 0n && e.totalFunding > 0n && e.g2 > 0n && e.totalFunding > e.g2 * 100n) out.push({ id: "tiny-minimum", text: "The minimum payment is very small next to the reward. A small minimum makes qualifying payments cheap to produce." });
  return out;
}
