import type { Address, Hash } from "viem";
import type { EventRow, ProgramView } from "./data";
import { exposure, ratio, type Exposure, type Ratio, type Terms } from "./economics";

/**
 * The Adoption Integrity Engine: a deterministic reading of one programme's payments. It measures; it does not judge.
 *
 * What it does: takes contract state and the programme's events, and states how the qualifying payments are distributed (by payer, by
 * amount, by time), with the numbers, the thresholds used and the transactions behind every observation.
 *
 * What it does not do: score, rank or label anyone. There is no composite number, no "risk", no "suspicious". A payer who paid several
 * merchants may be a loyal customer; payments at exactly the minimum may be a rational response to the programme's own incentive; a repeat
 * payment just after the interval may simply be a merchant who read the rules. Every observation carries what it does and does not show.
 * It also cannot stop an earned reward: the contract is immutable, so this is for designing programmes and inspecting evidence afterwards.
 *
 * Exactness: counts are integers; shares and the concentration index are exact fractions of integers (never floating point), rounded
 * only for display. The result depends only on its input: the same programme state and events give the same report in any order.
 */

export type IntegrityConfig = {
  /** A repeat payment arriving within this share of the interval after eligibility is called "immediate". Basis points of the interval, clamped by the next two values. */
  immediateBps: number; immediateMinSeconds: number; immediateMaxSeconds: number;
  /** Activations no further apart than this form a cluster (a run where each is within the window of the one before it). */
  clusterWindowSeconds: number;
  /** A cluster is reported from this many activations. */
  clusterMin: number;
  /** The last share of the window counted as "near the end", in basis points. */
  nearEndBps: number;
  /** A payer is "shared" when it paid at least this many different merchants with qualifying payments. */
  sharedPayerMin: number;
  /** Amount bands, as multiples of the minimum invoice: exactly the minimum, up to 2x, up to 10x, above. */
  bandMultiples: [bigint, bigint];
};

export const DEFAULT_INTEGRITY_CONFIG: IntegrityConfig = {
  immediateBps: 1000, immediateMinSeconds: 300, immediateMaxSeconds: 3600,
  clusterWindowSeconds: 3600, clusterMin: 2,
  nearEndBps: 1000, sharedPayerMin: 2, bandMultiples: [2n, 10n],
};

export type PaymentRecord = {
  invoiceId: bigint; merchant: Address; payer: Address; amount: bigint;
  /** Chain time of the payment, when known. Qualifying payments always have it (from contract state). */
  at?: number; tx?: Hash;
  role: "first" | "activation" | "additional";
};

export type PayerRow = {
  payer: Address; payments: number; merchants: Address[]; volume: bigint;
  paymentShare: Ratio | undefined; volumeShare: Ratio | undefined; txs: Hash[];
};

export type ActivationRecord = {
  merchant: Address; firstInvoiceId: bigint; activationInvoiceId: bigint;
  firstAt: number; activatedAt: number; elapsedSeconds: number; requiredSeconds: number; slackSeconds: number;
  firstPayer: Address; activatingPayer: Address; samePayer: boolean;
  firstTx?: Hash; activationTx?: Hash;
};

export type Observation<T = unknown> = { count: number; of: number; share: Ratio | undefined; items: T[]; complete: boolean };

export type IntegrityReport = {
  programmeId: string;
  snapshot: { blockNumber?: bigint; timestamp: number };
  /** Where the events came from and whether they are complete. */
  evidence: { source: "explorer" | "rpc" | "contract state only"; historyComplete: boolean; paymentsKnown: number; paymentsTotal: number; note?: string };
  thresholds: IntegrityConfig & { immediateSeconds: number; nearEndFrom: number };
  qualifying: PaymentRecord[];
  activations: ActivationRecord[];
  distinctPayers: number;
  payers: PayerRow[];
  concentration: {
    /** Herfindahl-Hirschman Index of qualifying payments by payer, on the usual 0 to 10,000 scale (10,000: one payer made them all). Exact fraction and display value. */
    hhiByPayments: Ratio | undefined;
    hhiByVolume: Ratio | undefined;
    largest: PayerRow | undefined;
    sharedPayers: PayerRow[];
  };
  repeat: { activated: number; samePayerBothPayments: number; differentPayers: number; note: string };
  minimum: { equalToMinimum: Observation; median: bigint | undefined; smallest: bigint | undefined; largest: bigint | undefined; bands: { label: string; count: number }[]; minAmount: bigint };
  timing: {
    immediateRepeats: Observation<{ merchant: Address; afterEligibleSeconds: number; tx?: Hash }>;
    activationClusters: { merchants: Address[]; spanSeconds: number; from: number; txs: Hash[] }[];
    nearEnd: Observation<PaymentRecord>;
    earlyRepeats: Observation<PaymentRecord>;
  };
  exposure: Exposure;
  limitations: string[];
};

const pct = (n: bigint, d: bigint) => ratio(n * 100n, d, 1);

/** The payments the report can see: every wallet's first and activating payment from contract state, every other paid invoice from events. */
export function paymentRecords(v: ProgramView): PaymentRecord[] {
  const byId = new Map<string, PaymentRecord>();
  const roleOf = (merchant: string, invoiceId: bigint): PaymentRecord["role"] => {
    const m = v.merchants.find((x) => x.address.toLowerCase() === merchant.toLowerCase());
    if (m && m.firstPaidAt > 0n && m.firstInvoiceId === invoiceId) return "first";
    if (m && m.activated && m.activationInvoiceId === invoiceId) return "activation";
    return "additional";
  };
  for (const tl of v.timelines) {
    for (const mk of tl.marks) {
      byId.set(mk.invoiceId.toString(), { invoiceId: mk.invoiceId, merchant: tl.address, payer: mk.payer, amount: mk.amount, at: mk.at, tx: mk.tx, role: mk.role === "extra" ? "additional" : mk.role });
    }
  }
  const seen = new Set<string>();
  for (const e of v.events) {
    if (e.name !== "InvoicePaid") continue;
    const id = e.args.invoiceId as bigint;
    const key = `${e.tx}:${e.logIndex}`;
    if (seen.has(key)) continue; // the same log delivered twice (an index that overlaps itself)
    seen.add(key);
    const have = byId.get(id.toString());
    if (have) { have.tx ??= e.tx; continue; }
    const merchant = e.args.merchant as Address;
    byId.set(id.toString(), { invoiceId: id, merchant, payer: e.args.payer as Address, amount: e.args.amount as bigint, at: e.time, tx: e.tx, role: roleOf(merchant, id) });
  }
  return [...byId.values()].sort((a, b) => (a.invoiceId < b.invoiceId ? -1 : a.invoiceId > b.invoiceId ? 1 : 0));
}

const byAddress = (a: string, b: string) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);

export function analyseIntegrity(v: ProgramView, config: IntegrityConfig = DEFAULT_INTEGRITY_CONFIG): IntegrityReport {
  const t = v.program.terms;
  const minGap = Number(t.minGap);
  const start = Number(t.start), end = Number(t.end);
  const all = paymentRecords(v);
  const qualifying = all.filter((p) => p.role !== "additional");
  const additional = all.filter((p) => p.role === "additional");
  const paymentsTotal = v.timelines.reduce((n, tl) => n + tl.paidCount, 0);
  const complete = all.length >= paymentsTotal;

  // ---- payers, over qualifying payments (exact: contract state names every one)
  const totalQ = BigInt(qualifying.length);
  const totalVol = qualifying.reduce((a, p) => a + p.amount, 0n);
  const rows = new Map<string, { payer: Address; payments: number; merchants: Set<string>; merchantAddrs: Address[]; volume: bigint; txs: Hash[] }>();
  for (const p of qualifying) {
    const k = p.payer.toLowerCase();
    const r = rows.get(k) ?? { payer: p.payer, payments: 0, merchants: new Set<string>(), merchantAddrs: [], volume: 0n, txs: [] };
    r.payments++; r.volume += p.amount;
    if (!r.merchants.has(p.merchant.toLowerCase())) { r.merchants.add(p.merchant.toLowerCase()); r.merchantAddrs.push(p.merchant); }
    if (p.tx) r.txs.push(p.tx);
    rows.set(k, r);
  }
  const payers: PayerRow[] = [...rows.values()].map((r) => ({
    payer: r.payer, payments: r.payments, merchants: r.merchantAddrs.sort(byAddress), volume: r.volume,
    paymentShare: totalQ > 0n ? pct(BigInt(r.payments), totalQ) : undefined, volumeShare: totalVol > 0n ? pct(r.volume, totalVol) : undefined, txs: r.txs,
  })).sort((a, b) => b.payments - a.payments || (a.volume < b.volume ? 1 : a.volume > b.volume ? -1 : 0) || byAddress(a.payer, b.payer));
  const hhi = (xs: bigint[], total: bigint) => (total > 0n ? ratio(xs.reduce((a, x) => a + x * x, 0n) * 10_000n, total * total, 0) : undefined);

  // ---- repeat-payment records for activated wallets
  const record = (m: ProgramView["merchants"][number]): ActivationRecord | undefined => {
    if (!m.activated) return undefined;
    const first = qualifying.find((p) => p.merchant.toLowerCase() === m.address.toLowerCase() && p.role === "first");
    const act = qualifying.find((p) => p.merchant.toLowerCase() === m.address.toLowerCase() && p.role === "activation");
    if (!first || !act || first.at === undefined || act.at === undefined) return undefined;
    const elapsed = act.at - first.at;
    return { merchant: m.address, firstInvoiceId: first.invoiceId, activationInvoiceId: act.invoiceId, firstAt: first.at, activatedAt: act.at, elapsedSeconds: elapsed, requiredSeconds: minGap, slackSeconds: elapsed - minGap, firstPayer: first.payer, activatingPayer: act.payer, samePayer: first.payer.toLowerCase() === act.payer.toLowerCase(), firstTx: first.tx, activationTx: act.tx };
  };
  const activations = v.merchants.map(record).filter((x): x is ActivationRecord => !!x).sort((a, b) => a.activatedAt - b.activatedAt || byAddress(a.merchant, b.merchant));
  const same = activations.filter((a) => a.samePayer).length;

  // ---- minimum-payment concentration
  const amounts = qualifying.map((p) => p.amount).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const median = amounts.length === 0 ? undefined : amounts.length % 2 ? amounts[(amounts.length - 1) / 2] : (amounts[amounts.length / 2 - 1] + amounts[amounts.length / 2]) / 2n;
  const [m2, m10] = config.bandMultiples;
  const band = (lo: bigint | undefined, hi: bigint | undefined) => qualifying.filter((p) => (lo === undefined || p.amount > lo) && (hi === undefined || p.amount <= hi)).length;
  const atMin = qualifying.filter((p) => p.amount === t.minAmount);

  // ---- timing
  const immediateSeconds = Math.min(config.immediateMaxSeconds, Math.max(config.immediateMinSeconds, Math.floor((minGap * config.immediateBps) / 10_000)));
  const immediate = activations.map((a) => ({ merchant: a.merchant, afterEligibleSeconds: a.activatedAt - (a.firstAt + minGap), tx: a.activationTx })).filter((x) => x.afterEligibleSeconds <= immediateSeconds);
  const clusters: IntegrityReport["timing"]["activationClusters"] = [];
  let run: ActivationRecord[] = [];
  const flush = () => { if (run.length >= config.clusterMin) clusters.push({ merchants: run.map((a) => a.merchant), spanSeconds: run[run.length - 1].activatedAt - run[0].activatedAt, from: run[0].activatedAt, txs: run.flatMap((a) => (a.activationTx ? [a.activationTx] : [])) }); run = []; };
  for (const a of activations) { if (run.length && a.activatedAt - run[run.length - 1].activatedAt > config.clusterWindowSeconds) flush(); run.push(a); }
  flush();
  const nearEndFrom = end - Math.floor(((end - start) * config.nearEndBps) / 10_000);
  const nearEndItems = qualifying.filter((p) => p.at !== undefined && p.at >= nearEndFrom);
  const earlyItems = additional.filter((p) => {
    const m = v.merchants.find((x) => x.address.toLowerCase() === p.merchant.toLowerCase());
    return !!m && m.firstPaidAt > 0n && p.at !== undefined && p.at < Number(m.firstPaidAt) + minGap;
  });
  const obs = <T,>(items: T[], of: number, ok: boolean): Observation<T> => ({ count: items.length, of, share: of > 0 ? pct(BigInt(items.length), BigInt(of)) : undefined, items, complete: ok });

  const terms: Terms = { minAmount: t.minAmount, threshold1: t.threshold1, amount1: t.amount1, threshold2: t.threshold2, amount2: t.amount2 };
  const source = v.history.status === "ready" ? v.history.source : "contract state only";
  const limitations = [
    "Wallet activation shows two qualifying payments a set time apart to an enrolled wallet. It does not show unique customers, genuine sales, independent counterparties or organic demand.",
    "A shared payer, a payment at exactly the minimum, or a repeat just after the interval each has innocent explanations. These are observations about the payments, not findings about anyone.",
    "The contract cannot see reimbursement outside the programme, or whether a payer's money is independent of the cohort.",
    "This analysis cannot hold, reverse or reduce a reward that the immutable contract has earned. It informs programme design and the inspection of evidence.",
    ...(v.history.status === "ready" && !v.history.complete ? ["Event history is incomplete: payments the contract counted but the events did not return are not analysed. Observations about additional and early payments are lower bounds."] : []),
    ...(v.history.status === "unavailable" ? ["Event history could not be loaded. Qualifying payments come from contract state and are complete; everything about additional payments is missing."] : []),
    ...(v.history.status === "loading" ? ["Event history is still loading, so transaction links and additional payments are not yet included."] : []),
    ...(qualifying.some((p) => !p.tx) ? ["Some payments have no transaction link because the event history did not include them."] : []),
  ];

  return {
    programmeId: v.id.toString(),
    snapshot: { blockNumber: (v as { chainBlock?: bigint }).chainBlock, timestamp: v.chainNow },
    evidence: { source, historyComplete: v.history.status === "ready" && v.history.complete && complete, paymentsKnown: all.length, paymentsTotal, note: v.history.status === "ready" ? v.history.note : v.history.status === "unavailable" ? v.history.note : undefined },
    thresholds: { ...config, immediateSeconds, nearEndFrom },
    qualifying, activations,
    distinctPayers: payers.length,
    payers,
    concentration: {
      hhiByPayments: hhi(payers.map((p) => BigInt(p.payments)), totalQ),
      hhiByVolume: hhi(payers.map((p) => p.volume), totalVol),
      largest: payers[0],
      sharedPayers: payers.filter((p) => p.merchants.length >= config.sharedPayerMin),
    },
    repeat: {
      activated: activations.length, samePayerBothPayments: same, differentPayers: activations.length - same,
      note: "A repeat payment to a merchant is what the programme pays for. A repeat payment from the same payer address is not the same as an independent customer coming back, which this evidence cannot establish.",
    },
    minimum: {
      equalToMinimum: obs(atMin, qualifying.length, true), median, smallest: amounts[0], largest: amounts[amounts.length - 1],
      bands: [
        { label: "exactly the minimum", count: atMin.length },
        { label: `above it, up to ${m2}x`, count: band(t.minAmount, t.minAmount * m2) },
        { label: `above ${m2}x, up to ${m10}x`, count: band(t.minAmount * m2, t.minAmount * m10) },
        { label: `above ${m10}x`, count: band(t.minAmount * m10, undefined) },
      ],
      minAmount: t.minAmount,
    },
    timing: {
      immediateRepeats: obs(immediate, activations.length, true),
      activationClusters: clusters,
      nearEnd: obs(nearEndItems, qualifying.length, true),
      earlyRepeats: obs(earlyItems, additional.length, complete),
    },
    exposure: exposure(terms),
    limitations,
  };
}
