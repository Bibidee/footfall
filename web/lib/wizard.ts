import { getAddress, isAddress, type Address } from "viem";
import type { Policy, Tier } from "../../helper";
import { evaluateCohort, type CohortEvaluation } from "./cohort";
import { exposure, warnings as exposureWarnings, type Exposure, type Terms, type Warning } from "./economics";
import { parseToken } from "./format";
import { normaliseQieName, type NameResolution } from "./qieid";

/**
 * The creation wizard's model: what the funder has typed (`Draft`), and a verdict on it (`evaluate`). Pure: the clock and the QIE ID
 * answers are passed in. Every rule mirrors one the contract enforces in `createProgram` (and the contract's own error is named in the
 * message), plus two safety margins the contract does not have. The contract has the final say; these checks only keep a person from
 * signing something it would refuse, and from signing something they did not mean.
 */

export const UNIT = { minutes: 60, hours: 3600, days: 86400 } as const;
export type Unit = keyof typeof UNIT;
export const UINT128_MAX = (1n << 128n) - 1n;
export const UINT32_MAX = 4_294_967_295;
/** The end must be at least this far ahead so the programme is still open when the transaction is mined. A margin of the app's, not the contract's. */
export const END_MARGIN_SECONDS = 300;
/** A repeat interval under a day shows the mechanism but is not a pilot. */
export const REHEARSAL_GAP_SECONDS = 86_400;

export type AckId = "terms" | "consent" | "collusion" | "rehearsal" | "exposure";
export const EMPTY_ACKS: Record<AckId, boolean> = { terms: false, consent: false, collusion: false, rehearsal: false, exposure: false };

export type PresetId = "pilot" | "rehearsal" | "custom";
export type Draft = {
  preset: PresetId;
  /** The builder: a wallet address or a QIE ID, as typed. */
  beneficiary: string;
  /** One entry per merchant wallet: an address or a QIE ID, as typed. */
  entries: string[];
  /** datetime-local strings ("2026-11-28T14:00", the viewer's local time). Empty until the clock is read. */
  start: string; end: string;
  gapN: string; gapUnit: Unit;
  minAmt: string;
  t1: string; a1: string; t2: string; a2: string;
  ack: Record<AckId, boolean>;
};

export type Preset = {
  id: Exclude<PresetId, "custom">;
  title: string;
  kind: "pilot" | "rehearsal";
  summary: string;
  /** Seconds from the start to the end. */
  lasts: number;
  gapN: string; gapUnit: Unit; minAmt: string;
  t1: string; a1: string; t2: string; a2: string;
};

/**
 * Starting points, not recommendations of an amount: a funder edits every number. Both are written so that the reward each tier
 * releases stays below the gross payment volume that reaches it (see economics.ts), so neither opens the review with a warning.
 */
export const PRESETS: readonly Preset[] = [
  {
    id: "pilot", title: "Commercial pilot", kind: "pilot", lasts: 14 * 86400,
    summary: "Two weeks. A wallet activates when a customer pays it twice, at least a day apart, 5 or more each. Sized for a cohort of six or more.",
    gapN: "24", gapUnit: "hours", minAmt: "5", t1: "3", a1: "10", t2: "6", a2: "20",
  },
  {
    id: "rehearsal", title: "Rehearsal", kind: "rehearsal", lasts: 30 * 60,
    summary: "Thirty minutes with a two-minute repeat interval, so the whole mechanism can be seen in one sitting. Not a pilot: keep it out of any traction claim.",
    gapN: "2", gapUnit: "minutes", minAmt: "0.1", t1: "2", a1: "0.2", t2: "3", a2: "0.2",
  },
];

export const toLocalInput = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** The fields a preset sets, from a chain-time "now" in milliseconds. It never touches the builder or the cohort. */
export function presetFields(id: Exclude<PresetId, "custom">, nowMs: number): Pick<Draft, "start" | "end" | "gapN" | "gapUnit" | "minAmt" | "t1" | "a1" | "t2" | "a2"> {
  const p = PRESETS.find((x) => x.id === id)!;
  return { start: toLocalInput(nowMs), end: toLocalInput(nowMs + p.lasts * 1000), gapN: p.gapN, gapUnit: p.gapUnit, minAmt: p.minAmt, t1: p.t1, a1: p.a1, t2: p.t2, a2: p.a2 };
}

/** A new draft with the pilot's numbers. Start and end are empty until the chain clock has been read, so server and client render the same. */
export function initialDraft(): Draft {
  const p = PRESETS[0];
  return { preset: "pilot", beneficiary: "", entries: [], start: "", end: "", gapN: p.gapN, gapUnit: p.gapUnit, minAmt: p.minAmt, t1: p.t1, a1: p.a1, t2: p.t2, a2: p.a2, ack: { ...EMPTY_ACKS } };
}

/** A whole number typed by a person, or NaN. "2.5", "-1", "1e3" and " " are not whole numbers; nine digits keeps it inside a uint32. */
export const wholeNumber = (s: string) => (/^\d{1,9}$/.test(s.trim()) ? Number(s.trim()) : NaN);

export type Ctx = {
  /** Chain time in milliseconds (the contract compares against block.timestamp). */
  nowMs: number;
  /** The connected wallet, if any: the funder. */
  funder?: string;
  resolutions: ReadonlyMap<string, NameResolution>;
};

export type BuilderCheck =
  | { status: "empty" }
  | { status: "pending"; name: string }
  | { status: "ok"; address: Address; name?: string }
  | { status: "invalid"; kind: "format" | "checksum" | "zero" | "name" | "unregistered" | "unavailable" | "funder"; message: string };

const ZERO = /^0x0{40}$/i;

export function checkBuilder(text: string, funder: string | undefined, resolutions: ReadonlyMap<string, NameResolution>): BuilderCheck {
  const t = text.trim();
  if (!t) return { status: "empty" };
  let address: string;
  let name: string | undefined;
  if (/\.qie$/i.test(t)) {
    const n = normaliseQieName(t);
    if (!n) return { status: "invalid", kind: "name", message: "That is not a valid QIE ID. Use lower-case letters, digits and hyphens, ending in .qie." };
    const r = resolutions.get(n);
    if (!r) return { status: "pending", name: n };
    if (r.status === "unregistered") return { status: "invalid", kind: "unregistered", message: "That QIE ID has no wallet address on record. Enter the wallet address instead." };
    if (r.status === "unavailable") return { status: "invalid", kind: "unavailable", message: r.reason };
    address = r.address; name = n;
  } else if (isAddress(t, { strict: false })) {
    if (ZERO.test(t)) return { status: "invalid", kind: "zero", message: "That is the zero address, which can receive nothing." };
    if (!isAddress(t)) return { status: "invalid", kind: "checksum", message: "The capital letters in that address do not match its checksum, so it may have a typo. Copy it again." };
    address = t;
  } else {
    return { status: "invalid", kind: "format", message: "Enter a wallet address (0x followed by 40 characters) or a QIE ID such as name.qie." };
  }
  if (ZERO.test(address)) return { status: "invalid", kind: "zero", message: "That is the zero address, which can receive nothing." };
  const checksummed = getAddress(address);
  if (funder && checksummed.toLowerCase() === funder.toLowerCase()) return { status: "invalid", kind: "funder", message: "The builder cannot be the funder. They must be two different wallets." };
  return { status: "ok", address: checksummed, name };
}

export type Conditions = {
  minAmount?: bigint; gapSeconds?: number; startSec?: number; endSec?: number;
  /** Messages by the field they belong to. */
  fieldErrors: Partial<Record<"minAmt" | "gap" | "start" | "end", string>>;
  rehearsal: boolean;
};

export function checkConditions(d: Draft, ctx: Ctx): Conditions {
  const fieldErrors: Conditions["fieldErrors"] = {};
  const minAmount = parseToken(d.minAmt);
  if (minAmount === undefined) fieldErrors.minAmt = "Enter an amount with at most 6 decimals, for example 5 or 0.5.";
  else if (minAmount === 0n) fieldErrors.minAmt = "The minimum must be above zero (the contract refuses a programme with no minimum).";
  else if (minAmount > UINT128_MAX) fieldErrors.minAmt = "That amount is larger than the contract can store.";

  const startMs = d.start ? new Date(d.start).getTime() : NaN;
  const endMs = d.end ? new Date(d.end).getTime() : NaN;
  const startSec = Number.isFinite(startMs) ? Math.floor(startMs / 1000) : undefined;
  const endSec = Number.isFinite(endMs) ? Math.floor(endMs / 1000) : undefined;
  const nowSec = Math.floor(ctx.nowMs / 1000);
  if (startSec === undefined) fieldErrors.start = "Choose when the programme starts.";
  if (endSec === undefined) fieldErrors.end = "Choose when the programme ends.";
  else if (startSec !== undefined && endSec <= startSec) fieldErrors.end = "The end must be after the start.";
  else if (endSec <= nowSec) fieldErrors.end = "The end is already in the past on the chain's clock.";
  else if (endSec < nowSec + END_MARGIN_SECONDS) fieldErrors.end = "Leave at least 5 minutes before the end, so the programme is still open when your transaction is mined.";

  const gapN = d.gapN.trim();
  let gapSeconds: number | undefined;
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(gapN) || Number(gapN) <= 0) fieldErrors.gap = "Enter a repeat interval above zero.";
  else {
    const g = Number(gapN) * UNIT[d.gapUnit];
    if (!Number.isInteger(g)) fieldErrors.gap = "The repeat interval must be a whole number of seconds (for example 90 minutes, not 1.3333 hours).";
    else if (startSec !== undefined && endSec !== undefined && endSec > startSec && g >= endSec - startSec) fieldErrors.gap = "The repeat interval must be shorter than the programme window, or no wallet could ever activate.";
    else gapSeconds = g;
  }
  const rehearsal = gapSeconds !== undefined && gapSeconds < REHEARSAL_GAP_SECONDS;
  return {
    minAmount: fieldErrors.minAmt ? undefined : minAmount,
    gapSeconds,
    startSec: fieldErrors.start ? undefined : startSec,
    endSec: fieldErrors.end ? undefined : endSec,
    fieldErrors, rehearsal,
  };
}

export type Milestones = {
  t1?: number; t2?: number; r1?: bigint; r2?: bigint;
  fieldErrors: Partial<Record<"t1" | "a1" | "t2" | "a2", string>>;
  /** Only when the four numbers are acceptable together. */
  terms?: Terms;
  exposure?: Exposure;
  warnings: Warning[];
};

export function checkMilestones(d: Draft, rosterSize: number, minAmount: bigint | undefined): Milestones {
  const fieldErrors: Milestones["fieldErrors"] = {};
  const th1 = wholeNumber(d.t1), th2 = wholeNumber(d.t2);
  const r1 = parseToken(d.a1), r2 = parseToken(d.a2);
  if (!Number.isInteger(th1) || th1 < 1) fieldErrors.t1 = "Enter a whole number of wallets, at least 1.";
  if (!Number.isInteger(th2) || th2 < 1) fieldErrors.t2 = "Enter a whole number of wallets, at least 1.";
  if (!fieldErrors.t1 && !fieldErrors.t2) {
    if (th1 >= th2) fieldErrors.t2 = "Tier 2 must need more activated wallets than tier 1.";
    else if (rosterSize > 0 && th2 > rosterSize) fieldErrors.t2 = `Tier 2 needs ${th2} wallets but the cohort has ${rosterSize}. Raise the cohort or lower the threshold.`;
  }
  const amountError = (r: bigint | undefined) => r === undefined ? "Enter an amount with at most 6 decimals." : r === 0n ? "A reward must be above zero." : r > UINT128_MAX ? "That amount is larger than the contract can store." : undefined;
  const e1 = amountError(r1), e2 = amountError(r2);
  if (e1) fieldErrors.a1 = e1;
  if (e2) fieldErrors.a2 = e2;
  const clean = Object.keys(fieldErrors).length === 0;
  if (!clean || minAmount === undefined) return { t1: Number.isInteger(th1) ? th1 : undefined, t2: Number.isInteger(th2) ? th2 : undefined, r1, r2, fieldErrors, warnings: [] };
  const terms: Terms = { minAmount, threshold1: th1, amount1: r1!, threshold2: th2, amount2: r2! };
  return { t1: th1, t2: th2, r1, r2, fieldErrors, terms, exposure: exposure(terms), warnings: exposureWarnings(terms) };
}

export type Evaluation = {
  builder: BuilderCheck;
  cohort: CohortEvaluation;
  conditions: Conditions;
  milestones: Milestones;
  /** What stands in the way of leaving stage 1 to 4, in words. Empty means the stage is complete. A lookup in progress is `waiting`, not an issue. */
  issues: [string[], string[], string[], string[]];
  /** A QIE ID lookup is still running. */
  waiting: boolean;
  /** The exact call the contract would receive. Present only when stages 1 to 4 are complete. */
  call?: { policy: Policy; roster: Address[]; tiers: [Tier, Tier]; total: bigint };
  rehearsal: boolean;
  /** The acknowledgements the review needs ticked for this programme before it can be funded. */
  requiredAcks: AckId[];
};

export function evaluate(d: Draft, ctx: Ctx): Evaluation {
  const builder = checkBuilder(d.beneficiary, ctx.funder, ctx.resolutions);
  const cohort = evaluateCohort(d.entries, { funder: ctx.funder, builder: builder.status === "ok" ? builder.address : undefined, resolutions: ctx.resolutions });
  const conditions = checkConditions(d, ctx);
  const milestones = checkMilestones(d, cohort.ok, conditions.minAmount);

  const s1: string[] = [];
  if (builder.status === "empty") s1.push("Enter the builder's wallet address or QIE ID.");
  else if (builder.status === "invalid") s1.push(builder.message);

  const s2: string[] = [];
  if (cohort.lines.length === 0) s2.push("Add the merchant wallets that will be enrolled (3 to 50).");
  if (cohort.problems > 0) s2.push(`Fix or remove ${cohort.problems} entr${cohort.problems === 1 ? "y" : "ies"} that cannot be used.`);
  if (cohort.size === "few" && cohort.lines.length > 0 && cohort.problems === 0) s2.push(`The contract needs at least 3 wallets. You have ${cohort.ok}.`);
  if (cohort.size === "many") s2.push(`The contract accepts at most 50 wallets. You have ${cohort.ok}.`);

  const s3 = Object.values(conditions.fieldErrors);
  const s4 = Object.values(milestones.fieldErrors);

  const waiting = builder.status === "pending" || cohort.pending > 0;
  const issues: Evaluation["issues"] = [s1, s2, s3, s4];
  const clean = !waiting && issues.every((x) => x.length === 0) && cohort.complete;

  let call: Evaluation["call"];
  if (clean && builder.status === "ok" && milestones.terms && conditions.minAmount !== undefined && conditions.gapSeconds !== undefined && conditions.startSec !== undefined && conditions.endSec !== undefined) {
    const tiers: [Tier, Tier] = [{ threshold: milestones.terms.threshold1, amount: milestones.terms.amount1 }, { threshold: milestones.terms.threshold2, amount: milestones.terms.amount2 }];
    call = {
      policy: { beneficiary: builder.address, start: BigInt(conditions.startSec), end: BigInt(conditions.endSec), minGap: BigInt(conditions.gapSeconds), minAmount: conditions.minAmount },
      roster: cohort.roster, tiers, total: tiers[0].amount + tiers[1].amount,
    };
  }

  const requiredAcks: AckId[] = ["terms", "consent", "collusion"];
  if (conditions.rehearsal) requiredAcks.push("rehearsal");
  if (milestones.warnings.length > 0) requiredAcks.push("exposure");
  return { builder, cohort, conditions, milestones, issues, waiting, call, rehearsal: conditions.rehearsal, requiredAcks };
}

/** Whether every acknowledgement this programme needs has been ticked. */
export const acknowledged = (ev: Evaluation, ack: Record<AckId, boolean>) => ev.requiredAcks.every((k) => ack[k]);

export const STAGES = [
  { id: "details", title: "Programme details", short: "Details" },
  { id: "cohort", title: "Merchant cohort", short: "Cohort" },
  { id: "conditions", title: "Activation conditions", short: "Conditions" },
  { id: "milestones", title: "Reward milestones", short: "Milestones" },
  { id: "review", title: "Integrity and financial review", short: "Review" },
  { id: "fund", title: "Review and fund", short: "Fund" },
] as const;
