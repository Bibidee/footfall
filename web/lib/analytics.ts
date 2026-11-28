import type { ProgramView } from "./data";
import { fmtAmount, fmtSpan, fmtStamp } from "./format";

/**
 * Programme analytics, every figure with its numerator, its denominator and where it comes from.
 *
 * Two kinds of source, never mixed up:
 *   - contract state: exact for the whole programme (activations, each wallet's first payment, how many payments each wallet received);
 *   - event history: the amount and payer of each payment. Only exact when every paid invoice is known; otherwise the figure is a lower
 *     bound and says so, so an incomplete history never passes for a complete one.
 *
 * Words matter here. A wallet that has activated has received two qualifying payments a set time apart. That is not a customer who came
 * back, a unique person, or retention. "Payments" here are paid invoices; "qualifying" means a wallet's first payment and the payment
 * that activated it; every other paid invoice is "additional".
 */

export type WalletStatus =
  | { kind: "activated"; at: number }
  | { kind: "awaiting-first" }
  | { kind: "awaiting-repeat"; eligibleAt: number }
  | { kind: "eligible"; since: number }
  | { kind: "closed"; hadFirst: boolean };

/** Where one enrolled wallet stands, from contract state and the chain's clock (`now`, seconds). */
export function walletStatus(tl: ProgramView["timelines"][number], v: Pick<ProgramView, "end">, now: number): WalletStatus {
  if (tl.activated) return { kind: "activated", at: tl.activatedAt ?? 0 };
  if (now >= v.end) return { kind: "closed", hadFirst: tl.firstPaidAt !== undefined };
  if (tl.firstPaidAt === undefined) return { kind: "awaiting-first" };
  const at = tl.repeatEligibleAt ?? tl.firstPaidAt;
  return now < at ? { kind: "awaiting-repeat", eligibleAt: at } : { kind: "eligible", since: at };
}

export type Metric = {
  id: string;
  label: string;
  /** What to show. Undefined when it cannot be stated (for example a ratio with nothing to divide by). */
  value?: string;
  /** What is counted, and out of what, in words. */
  basis: string;
  /** Where the figure comes from. */
  source: "contract state" | "event history";
  /** True when the figure is exact for the whole programme. False means a lower bound, shown as "at least". */
  complete: boolean;
  note?: string;
};

export type Analytics = {
  metrics: Metric[];
  by: Record<string, Metric>;
  counts: { activated: number; awaitingFirst: number; awaitingRepeat: number; eligibleNow: number; closedWithoutFirst: number; closedAfterFirst: number };
  /** Paid invoices whose amount and payer are known, and how many the contract says exist. */
  payments: { known: number; total: number; complete: boolean };
  statuses: Map<string, WalletStatus>;
};

const pct = (n: number, d: number) => {
  if (d <= 0) return undefined;
  const tenths = Math.round((n * 1000) / d);
  return `${tenths % 10 === 0 ? tenths / 10 : (tenths / 10).toFixed(1)}%`;
};

export function analyse(v: ProgramView, now: number): Analytics {
  const t = v.program.terms;
  const roster = v.program.rosterSize;
  const activated = v.program.activatedCount;

  const statuses = new Map<string, WalletStatus>();
  const counts = { activated: 0, awaitingFirst: 0, awaitingRepeat: 0, eligibleNow: 0, closedWithoutFirst: 0, closedAfterFirst: 0 };
  let qualifying = 0;
  let total = 0;
  for (const tl of v.timelines) {
    const s = walletStatus(tl, v, now);
    statuses.set(tl.address.toLowerCase(), s);
    if (s.kind === "activated") counts.activated++;
    else if (s.kind === "awaiting-first") counts.awaitingFirst++;
    else if (s.kind === "awaiting-repeat") { counts.awaitingRepeat++; }
    else if (s.kind === "eligible") { counts.awaitingRepeat++; counts.eligibleNow++; }
    else if (s.hadFirst) counts.closedAfterFirst++; else counts.closedWithoutFirst++;
    qualifying += (tl.firstPaidAt !== undefined ? 1 : 0) + (tl.activated ? 1 : 0);
    total += tl.paidCount;
  }

  // Every paid invoice whose amount and payer we know: the first and activating payment of each wallet from contract state, the rest from events.
  const paid = new Map<string, { amount: bigint; payer: string }>();
  for (const tl of v.timelines) for (const m of tl.marks) paid.set(m.invoiceId.toString(), { amount: m.amount, payer: m.payer.toLowerCase() });
  for (const e of v.events) {
    if (e.name === "InvoicePaid") paid.set(String(e.args.invoiceId), { amount: e.args.amount as bigint, payer: String(e.args.payer).toLowerCase() });
  }
  const known = paid.size;
  const allKnown = known >= total;
  let volume = 0n;
  const payers = new Set<string>();
  for (const p of paid.values()) { volume += p.amount; payers.add(p.payer); }

  const committed = t.amount1 + t.amount2;
  const earnedTotal = v.escrow.earned + v.escrow.claimed;
  const duration = Number(t.end - t.start);
  const lowerBound = "Event history does not cover every payment, so this is a lower bound.";

  const metrics: Metric[] = [
    { id: "activated", label: "Activated wallets", value: `${activated} of ${roster}`, basis: `Wallets with an activating payment recorded on-chain (numerator), out of the ${roster} enrolled wallets (denominator).`, source: "contract state", complete: true },
    { id: "activation-rate", label: "Activation rate", value: pct(activated, roster), basis: `${activated} activated ÷ ${roster} enrolled. It measures how much of the cohort has met the payment policy. It is not customer retention.`, source: "contract state", complete: true },
    { id: "awaiting-first", label: "Awaiting a first payment", value: `${counts.awaitingFirst} of ${roster}`, basis: "Enrolled wallets that have not yet received any qualifying payment, while the programme is open.", source: "contract state", complete: true },
    { id: "awaiting-repeat", label: "Awaiting a qualifying repeat payment", value: `${counts.awaitingRepeat} of ${roster}`, basis: "Wallets that received a first payment and have not activated, while the programme is open.", source: "contract state", complete: true },
    { id: "eligible-now", label: "Eligible for the repeat payment now", value: `${counts.eligibleNow} of ${roster}`, basis: `Of those awaiting a repeat payment, wallets whose ${fmtSpan(Number(t.minGap))} interval has passed, so the next payment would activate them.`, source: "contract state", complete: true },
    { id: "total-payments", label: "Programme payments", value: String(total), basis: "Every invoice paid to an enrolled wallet in this programme, however it counted. Each is a paid invoice, not a distinct customer.", source: "contract state", complete: true },
    { id: "qualifying-payments", label: "Qualifying activation payments", value: String(qualifying), basis: "Each wallet's first payment plus, for activated wallets, the payment that activated it.", source: "contract state", complete: true },
    { id: "additional-payments", label: "Additional payments", value: String(Math.max(0, total - qualifying)), basis: "Paid invoices that were neither a wallet's first payment nor its activating payment, including a second payment made before the interval passed.", source: "contract state", complete: true },
    { id: "gross-volume", label: "Gross payment volume", value: allKnown ? fmtAmount(volume) : `at least ${fmtAmount(volume)}`, basis: `The sum of the amounts of ${allKnown ? "all" : `the ${known} known of ${total}`} paid invoices.`, source: "event history", complete: allKnown, note: allKnown ? undefined : lowerBound },
    { id: "distinct-payers", label: "Distinct payer wallets", value: allKnown ? String(payers.size) : `at least ${payers.size}`, basis: `Different wallets that paid ${allKnown ? "any of the " + total : `among the ${known} known of ${total}`} invoices. A wallet is not a person.`, source: "event history", complete: allKnown, note: allKnown ? undefined : lowerBound },
    { id: "duration", label: "Programme duration", value: fmtSpan(duration), basis: `From the start (${fmtStamp(t.start)}) to the end (${fmtStamp(t.end)}).`, source: "contract state", complete: true },
    { id: "committed", label: "Total committed funding", value: fmtAmount(committed), basis: "Tier 1 reward plus tier 2 reward, deposited when the programme was created.", source: "contract state", complete: true },
    { id: "claimed", label: "Funding claimed", value: fmtAmount(v.escrow.claimed), basis: "Rewards actually paid to the builder so far.", source: "contract state", complete: true },
    { id: "cost-per-activated", label: "Committed funding per activated wallet", value: activated > 0 ? fmtAmount(committed / BigInt(activated)) : undefined, basis: `${fmtAmount(committed)} committed ÷ ${activated} activated, rounded down. This is the funder's full commitment spread over today's activations; it falls as more wallets activate.`, source: "contract state", complete: true, note: activated === 0 ? "Nothing to divide by yet: no wallet has activated." : undefined },
    { id: "earned-per-activated", label: "Earned funding per activated wallet", value: activated > 0 ? fmtAmount(earnedTotal / BigInt(activated)) : undefined, basis: `${fmtAmount(earnedTotal)} earned (claimed or still claimable) ÷ ${activated} activated, rounded down.`, source: "contract state", complete: true, note: activated === 0 ? "Nothing to divide by yet: no wallet has activated." : undefined },
  ];
  return { metrics, by: Object.fromEntries(metrics.map((m) => [m.id, m])), counts, payments: { known, total, complete: allKnown }, statuses };
}

export type ActionItem = { tier: 1 | 2; kind: "claim" | "refund"; amount: bigint };
export type NextAction = {
  kind: "not-started" | "in-progress" | "all-earned" | "settle" | "settled";
  headline: string;
  detail?: string;
  actions: ActionItem[];
};

/** What can be done with the programme right now, in a sentence. Tier state comes from the contract: 0 unmet, 1 earned, 2 claimed, 3 refunded. */
export function nextAction(v: ProgramView, now: number, account?: string): NextAction {
  const t = v.program.terms;
  const left = (secs: number) => fmtSpan(secs);
  if (now < v.start) {
    return { kind: "not-started", headline: `Opens ${fmtStamp(v.start)}`, detail: "Merchants can create invoices, and customers can pay them, from then.", actions: [] };
  }
  const [s1, s2] = v.tiers;
  if (now < v.end) {
    const activated = v.program.activatedCount;
    const claims: ActionItem[] = [];
    if (s1 === 1) claims.push({ tier: 1, kind: "claim", amount: t.amount1 });
    if (s2 === 1) claims.push({ tier: 2, kind: "claim", amount: t.amount2 });
    if (s1 === 0) {
      const need = Math.max(0, t.threshold1 - activated);
      return { kind: "in-progress", headline: `${need} more wallet${need === 1 ? "" : "s"} must activate to earn tier 1`, detail: `${left(v.end - now)} left in the programme window.`, actions: claims };
    }
    if (s2 === 0) {
      const need = Math.max(0, t.threshold2 - activated);
      return { kind: "in-progress", headline: `Tier 1 is earned. ${need} more wallet${need === 1 ? "" : "s"} must activate to earn tier 2`, detail: `${left(v.end - now)} left in the programme window. The builder can already claim what is earned.`, actions: claims };
    }
    return { kind: "all-earned", headline: "Both tiers are earned", detail: `${left(v.end - now)} left in the window. The builder can claim what is earned.`, actions: claims };
  }
  const actions: ActionItem[] = [];
  if (s1 === 1) actions.push({ tier: 1, kind: "claim", amount: t.amount1 });
  if (s2 === 1) actions.push({ tier: 2, kind: "claim", amount: t.amount2 });
  if (s1 === 0) actions.push({ tier: 1, kind: "refund", amount: t.amount1 });
  if (s2 === 0) actions.push({ tier: 2, kind: "refund", amount: t.amount2 });
  if (actions.length === 0) return { kind: "settled", headline: "Settled", detail: "Every tier has been claimed or refunded. Nothing is left to do.", actions };
  const me = account?.toLowerCase();
  const mine = actions.filter((a) => (a.kind === "claim" ? me === t.beneficiary.toLowerCase() : me === t.funder.toLowerCase()));
  const phrase = (a: ActionItem) => `${a.kind === "claim" ? "claim" : "refund"} tier ${a.tier} (${fmtAmount(a.amount)})`;
  const who = (a: ActionItem) => (a.kind === "claim" ? "the builder" : "the funder");
  return {
    kind: "settle",
    headline: mine.length ? `You can ${mine.map(phrase).join(" and ")}` : `Open: ${actions.map(phrase).join("; ")}`,
    detail: `Anyone can send these. The money can only go to ${[...new Set(actions.map(who))].join(" and ")}, the fixed address${actions.length > 1 && new Set(actions.map(who)).size > 1 ? "es" : ""} in the terms.`,
    actions,
  };
}
