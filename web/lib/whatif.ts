import type { PaymentMark, ProgramView, Timeline } from "./data";

/**
 * A hypothetical policy: the two rules a visitor can turn. Nothing here touches the chain.
 * The contract enforces the minimum when an invoice is created, so under a higher minimum an invoice below it could not have
 * existed: its payment is left out. The interval is enforced when a payment arrives (the first payment after the interval counts).
 */
export type Rules = { minGap: number; minAmount: bigint };

export type Outcome = {
  /** The payment that would count as the first one: the earliest at or above the minimum. */
  first?: PaymentMark;
  /** The payment that would activate the wallet: the earliest later one, also at or above the minimum, at least `minGap` seconds after the first. */
  second?: PaymentMark;
};

const byTime = (a: PaymentMark, b: PaymentMark) => a.at - b.at || Number(a.invoiceId - b.invoiceId);

/** The contract's rule, replayed over the payments recorded for one wallet. */
export function outcomeFor(t: Timeline, rules: Rules, start: number, end: number): Outcome {
  const pays = t.marks.filter((m) => m.at >= start && m.at <= end && m.amount >= rules.minAmount).sort(byTime);
  const first = pays[0];
  if (!first) return {};
  const second = pays.find((m) => m !== first && m.at >= first.at + rules.minGap);
  return { first, second };
}

export type WhatIf = {
  outcomes: Map<string, Outcome>;
  /** How many enrolled wallets would be activated. */
  activated: number;
  /** Which tiers that count would earn. */
  tiers: readonly [boolean, boolean];
  /** False when some payments are not drawn (the history is capped or not loaded), so the answer may differ from what the chain would say. */
  complete: boolean;
};

export function whatIf(v: ProgramView, rules: Rules): WhatIf {
  const outcomes = new Map<string, Outcome>();
  let activated = 0;
  let complete = true;
  for (const t of v.timelines) {
    const o = outcomeFor(t, rules, v.start, v.end);
    outcomes.set(t.address.toLowerCase(), o);
    if (o.second) activated += 1;
    if (t.hiddenExtras > 0 || v.history.status !== "ready") complete = false;
  }
  const t = v.program.terms;
  return { outcomes, activated, tiers: [activated >= Number(t.threshold1), activated >= Number(t.threshold2)], complete };
}

/** Values a knob steps through: the real one, and neighbours on either side of it, sorted and without repeats. */
export function stepsAround(real: number, multipliers: readonly number[]): number[] {
  const set = new Set<number>([real]);
  for (const m of multipliers) { const x = Math.round(real * m); if (x > 0) set.add(x); }
  return [...set].sort((a, b) => a - b);
}
