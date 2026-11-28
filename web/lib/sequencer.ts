import type { PaymentMark, ProgramView, Timeline } from "./data";
import { outcomeFor, stepsAround, type Rules } from "./whatif";

/**
 * The geometry and the knob values of the sequencer: pure functions, so the device draws the same thing on the server, in the
 * browser, and in the tests. Nothing here reads the chain; it arranges what the chain already said.
 */

export const MIN_STEPS = 10;
export const MAX_STEPS = 16;

/**
 * How many steps the grid has. A step is about half a repeat interval, so a wallet's first payment and the one that activates it
 * land on different pads; the count is clamped so the grid stays legible on a phone and does not look empty on a long programme.
 */
export function stepCount(span: number, gap: number): number {
  if (!(span > 0)) return MIN_STEPS;
  const ideal = gap > 0 ? Math.round(span / (gap / 2)) : MAX_STEPS;
  return Math.max(MIN_STEPS, Math.min(MAX_STEPS, ideal));
}

/** The pad a moment falls on. The window is cut into `n` equal steps; the end belongs to the last one. */
export const stepOf = (at: number, start: number, end: number, n: number) =>
  Math.min(n - 1, Math.max(0, Math.floor(((at - start) / (end - start)) * n)));

/** A moment as a fraction (0 to 1) of the window. */
export const fractionOf = (at: number, start: number, end: number) => Math.min(1, Math.max(0, (at - start) / (end - start)));

/** The middle of a pad, as a fraction (0 to 1) of the track. A payment's light sits there. */
export const padCenter = (step: number, n: number) => (step + 0.5) / n;

export type LedKind = "first" | "go" | "extra";
export type Led = { invoiceId: bigint; at: number; amount: bigint; payer: PaymentMark["payer"]; kind: LedKind; step: number };

const KIND: Record<PaymentMark["role"], LedKind> = { first: "first", activation: "go", extra: "extra" };

/**
 * A wallet's payments as the lights of its track. With no `rules` they are drawn as the chain recorded them (the contract's own
 * first / activating / does-not-count roles). With `rules` they are drawn as the same payments would count under that policy;
 * under a higher minimum a payment below it could not have been invoiced, so it is left out.
 */
export function ledsFor(t: Timeline, v: ProgramView, n: number, rules?: Rules): Led[] {
  const at = (m: PaymentMark) => stepOf(m.at, v.start, v.end, n);
  if (!rules) return t.marks.map((m) => ({ invoiceId: m.invoiceId, at: m.at, amount: m.amount, payer: m.payer, kind: KIND[m.role], step: at(m) }));
  const o = outcomeFor(t, rules, v.start, v.end);
  return t.marks
    .filter((m) => m.at >= v.start && m.at <= v.end && m.amount >= rules.minAmount)
    .map((m) => ({ invoiceId: m.invoiceId, at: m.at, amount: m.amount, payer: m.payer, kind: m === o.first ? "first" : m === o.second ? "go" : "extra", step: at(m) }) as Led)
    .sort((a, b) => a.at - b.at);
}

/** Where the repeat interval ends for a wallet: the first counted payment plus the interval. */
export function gateFor(leds: readonly Led[], gap: number): { from: number; to: number } | undefined {
  const first = leds.find((l) => l.kind === "first");
  return first ? { from: first.at, to: first.at + gap } : undefined;
}

/** The two payments of an activated wallet and the time between them, for the label above its track. */
export function spanOf(leds: readonly Led[]): { first: Led; go: Led; seconds: number } | undefined {
  const first = leds.find((l) => l.kind === "first");
  const go = leds.find((l) => l.kind === "go");
  return first && go ? { first, go, seconds: go.at - first.at } : undefined;
}

/** Keeps at most `max` values, always the real one, dropping those farthest from it. */
function cap<T extends number | bigint>(values: T[], real: T, max: number): T[] {
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (sorted.length <= max) return sorted;
  const ri = sorted.indexOf(real);
  let lo = 0, hi = sorted.length - 1;
  while (hi - lo + 1 > max) { if (ri - lo > hi - ri) lo += 1; else hi -= 1; }
  return sorted.slice(lo, hi + 1);
}

/**
 * The repeat intervals the knob stops at: the real one, a quarter, a half and double it, and for each activated wallet the first
 * interval that its activating payment would just miss (one second longer than the time between its two payments). Those last
 * stops are where the answer changes, so turning the knob always shows something the chain's own timestamps decide.
 */
export function intervalLadder(v: ProgramView, max = 9): number[] {
  const real = v.minGap;
  const set = new Set<number>(stepsAround(real, [0.25, 0.5, 2, 4]));
  for (const t of v.timelines) {
    const first = t.marks.find((m) => m.role === "first");
    const act = t.marks.find((m) => m.role === "activation");
    if (first && act && act.at > first.at) set.add(act.at - first.at + 1);
  }
  const stops = [...set].filter((x) => x > 0 && x < v.end - v.start);
  if (!stops.includes(real)) stops.push(real); // the real policy is always on the dial, whatever the window
  return cap(stops, real, max);
}

/** The minimum payments the knob stops at: the real one, half, double, five and ten times it, and every amount actually paid. */
export function amountLadder(v: ProgramView, max = 8): bigint[] {
  const real = v.program.terms.minAmount;
  const set = new Set<bigint>([real]);
  for (const k of [2n, 5n, 10n]) set.add(real * k);
  if (real >= 2n) set.add(real / 2n);
  for (const t of v.timelines) for (const m of t.marks) if (m.amount > 0n) set.add(m.amount);
  return cap([...set].filter((x) => x > 0n), real, max);
}

/** "02:00" under an hour, otherwise hours and days. The knob's value, for the display beside it. */
export function fmtKnobTime(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  if (s < 3600) return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return h ? `${d} d ${h} h` : `${d} d`;
  return m ? `${h} h ${String(m).padStart(2, "0")} m` : `${h} h`;
}
