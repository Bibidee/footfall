import { decodeEventLog, type Address, type Hash, type Hex } from "viem";
import { footfallAbi } from "../../helper";
import { analyse } from "./analytics";
import type { ChainState, ProgramView } from "./data";
import { analyseIntegrity, type IntegrityReport } from "./integrity";
import { checkPolicyHash, policyHashOf, type PolicyCheck, type PolicyTerms } from "./policy";

/**
 * The evidence export of one programme: everything a reviewer needs to understand why a reward was or was not released, in a form a machine can
 * read and a person can check, without trusting this page.
 *
 * Conventions, all deliberate:
 *   - every token quantity is a **decimal string of base units** (never a JSON number, which cannot hold 10^30 exactly); the decimals are stated;
 *   - times are Unix seconds (as the contract stores them) with an ISO form beside them;
 *   - "state" is what the contract says now; "derived" is computed from events and state and says how complete it is;
 *   - the policy hash is recomputed and the outcome is `match`, `mismatch` or `not-performed`: nothing is ever labelled verified unless it matched.
 */
export const REPORT_SCHEMA = "footfall.evidence/1";

export type ReportContext = {
  chain: { id: number; name: string; explorer: string };
  contract: Address;
  token: { address?: Address; symbol: string; decimals: number };
  /** QIE IDs the viewer looked up, by lower-case address, with when and how long. Absent unless asked for. */
  identities?: { names: Record<string, string | null>; at: number; ms: number };
  /** Wall clock (ms) the report is generated at. */
  now: number;
};

const iso = (sec: number) => new Date(sec * 1000).toISOString();
const dec = (v: bigint) => v.toString();

export type Report = ReturnType<typeof buildReport>;

export function buildReport(v: ProgramView, ctx: ReportContext) {
  const t = v.program.terms;
  const now = v.chainNow;
  const a = analyse(v, now);
  const integrity: IntegrityReport = analyseIntegrity(v);
  const terms: PolicyTerms = { funder: t.funder, beneficiary: t.beneficiary, start: t.start, end: t.end, minGap: t.minGap, minAmount: t.minAmount, threshold1: t.threshold1, amount1: t.amount1, threshold2: t.threshold2, amount2: t.amount2 };
  let verification: PolicyCheck | undefined;
  try { verification = checkPolicyHash({ chainId: ctx.chain.id, contract: ctx.contract, programId: v.id, terms, roster: v.roster, stored: v.program.policyHash }); } catch { verification = undefined; }
  const name = (addr: string) => ctx.identities?.names[addr.toLowerCase()] ?? null;
  const tx = (h?: Hash) => (h ? { hash: h, url: `${ctx.chain.explorer}/tx/${h}` } : null);
  const events = (n: string) => v.events.filter((e) => e.name === n);

  const activations = integrity.activations.map((r) => ({
    merchant: r.merchant, qieId: ctx.identities ? name(r.merchant) : undefined,
    firstInvoiceId: dec(r.firstInvoiceId), activatingInvoiceId: dec(r.activationInvoiceId),
    firstPayer: r.firstPayer, activatingPayer: r.activatingPayer, samePayer: r.samePayer,
    firstPaidAt: r.firstAt, firstPaidAtIso: iso(r.firstAt), activatedAt: r.activatedAt, activatedAtIso: iso(r.activatedAt),
    requiredIntervalSeconds: r.requiredSeconds, actualIntervalSeconds: r.elapsedSeconds,
    firstAmount: dec(integrity.qualifying.find((p) => p.invoiceId === r.firstInvoiceId)?.amount ?? 0n),
    activatingAmount: dec(integrity.qualifying.find((p) => p.invoiceId === r.activationInvoiceId)?.amount ?? 0n),
    firstTx: tx(r.firstTx), activatingTx: tx(r.activationTx),
  }));

  return {
    schema: REPORT_SCHEMA,
    generatedAt: iso(Math.floor(ctx.now / 1000)),
    generatedAtUnix: Math.floor(ctx.now / 1000),
    snapshot: {
      chainId: v.snapshot?.chainId ?? ctx.chain.id,
      blockNumber: v.chainBlock === undefined ? null : dec(v.chainBlock),
      blockHash: v.snapshot?.hash ?? null,
      blockTimestampUnix: v.chainNow, blockTimestampIso: iso(v.chainNow),
      /** Kept for readers of the first version of this file: the same value as blockTimestamp*. */
      chainTimeUnix: v.chainNow, chainTimeIso: iso(v.chainNow),
      retrievedAtUnix: v.snapshot ? Math.floor(v.snapshot.retrievedAt / 1000) : null,
      retrievedAtIso: v.snapshot ? iso(Math.floor(v.snapshot.retrievedAt / 1000)) : null,
      blockHashRechecked: v.snapshot?.hashRechecked ?? null,
      scope: "Programme terms, roster, merchants, escrow, tiers and the activation invoices are contract state at this one block; the events listed stop at it. Reading one block consistently is not finality.",
    },
    chain: { id: ctx.chain.id, name: ctx.chain.name, explorer: ctx.chain.explorer },
    contract: { address: ctx.contract, explorerUrl: `${ctx.chain.explorer}/address/${ctx.contract}` },
    token: { address: ctx.token.address ?? null, symbol: ctx.token.symbol, decimals: ctx.token.decimals, quantities: "decimal strings of base units" },
    programme: {
      id: dec(v.id),
      funder: t.funder, beneficiary: t.beneficiary,
      terms: {
        startUnix: Number(t.start), startIso: iso(Number(t.start)), endUnix: Number(t.end), endIso: iso(Number(t.end)),
        minGapSeconds: Number(t.minGap), minAmount: dec(t.minAmount),
        tier1: { threshold: t.threshold1, amount: dec(t.amount1) }, tier2: { threshold: t.threshold2, amount: dec(t.amount2) },
        rosterSize: v.program.rosterSize,
      },
      roster: [...v.roster],
      policy: {
        hash: v.program.policyHash,
        encoding: "keccak256(abi.encode(chainId, contract, programId, terms, roster)); see docs/POLICY_ENCODING.md",
        verification: verification
          ? { outcome: verification.matches ? "match" : "mismatch", recomputed: verification.recomputed }
          : { outcome: "not-performed", recomputed: null },
      },
      rehearsal: v.rehearsal,
    },
    state: {
      source: "contract state (exact)",
      activatedWallets: v.program.activatedCount,
      tiers: [{ tier: 1, state: ["unmet", "earned", "claimed", "refunded"][v.tiers[0]] }, { tier: 2, state: ["unmet", "earned", "claimed", "refunded"][v.tiers[1]] }],
      money: { deposited: dec(v.escrow.deposited), earnedUnclaimed: dec(v.escrow.earned), locked: dec(v.escrow.locked), claimed: dec(v.escrow.claimed), refunded: dec(v.escrow.refunded), remaining: dec(v.escrow.remaining) },
      tierEarnedAtUnix: v.tierEarnedAt,
      claimedTx: events("Claimed").map((e) => ({ tier: Number(e.args.tier), amount: dec(e.args.amount as bigint), ...tx(e.tx)! })),
      refundedTx: events("Refunded").map((e) => ({ tier: Number(e.args.tier), amount: dec(e.args.amount as bigint), ...tx(e.tx)! })),
      creationTx: tx(events("ProgramCreated")[0]?.tx),
    },
    derived: {
      source: "contract state and events",
      coverage: { paymentsKnown: integrity.evidence.paymentsKnown, paymentsTotal: integrity.evidence.paymentsTotal, historyComplete: integrity.evidence.historyComplete, eventSource: integrity.evidence.source, note: integrity.evidence.note ?? null },
      metrics: a.metrics.map((m) => ({ id: m.id, label: m.label, value: m.value ?? null, complete: m.complete, source: m.source, basis: m.basis })),
    },
    activations,
    qualifyingPayments: integrity.qualifying.map((p) => ({
      invoiceId: dec(p.invoiceId), merchant: p.merchant, merchantQieId: ctx.identities ? name(p.merchant) : undefined, payer: p.payer, amount: dec(p.amount),
      paidAtUnix: p.at ?? null, paidAtIso: p.at === undefined ? null : iso(p.at), role: p.role, tx: tx(p.tx),
    })),
    integrity: {
      note: "Observations, not verdicts. There is no score. See limitations.",
      thresholds: integrity.thresholds,
      distinctPayers: integrity.distinctPayers,
      concentration: {
        hhiByPayments: integrity.concentration.hhiByPayments?.text ?? null, hhiByVolume: integrity.concentration.hhiByVolume?.text ?? null,
        largestPayer: integrity.concentration.largest ? { payer: integrity.concentration.largest.payer, paymentShare: integrity.concentration.largest.paymentShare?.text ?? null, volumeShare: integrity.concentration.largest.volumeShare?.text ?? null } : null,
        sharedPayers: integrity.concentration.sharedPayers.map((p) => ({ payer: p.payer, merchants: p.merchants, payments: p.payments })),
      },
      payers: integrity.payers.map((p) => ({ payer: p.payer, payments: p.payments, volume: dec(p.volume), paymentShare: p.paymentShare?.text ?? null, volumeShare: p.volumeShare?.text ?? null, merchantsPaid: p.merchants.length })),
      repeat: integrity.repeat,
      minimum: { equalToMinimum: integrity.minimum.equalToMinimum.count, ofQualifying: integrity.minimum.equalToMinimum.of, median: integrity.minimum.median === undefined ? null : dec(integrity.minimum.median), bands: integrity.minimum.bands },
      timing: {
        immediateRepeats: integrity.timing.immediateRepeats.count, activationClusters: integrity.timing.activationClusters.length,
        nearEnd: integrity.timing.nearEnd.count, earlyRepeats: { count: integrity.timing.earlyRepeats.count, complete: integrity.timing.earlyRepeats.complete },
      },
      exposure: { valid: integrity.exposure.valid, totalFunding: dec(integrity.exposure.totalFunding), tier1GrossVolume: dec(integrity.exposure.g1), tier2CumulativeGrossVolume: dec(integrity.exposure.g2), incrementalGrossVolume: dec(integrity.exposure.gIncremental), tier1Ratio: integrity.exposure.tier1?.text ?? null, cumulativeRatio: integrity.exposure.cumulative?.text ?? null, marginalRatio: integrity.exposure.marginal?.text ?? null },
    },
    identity: ctx.identities ? { source: "QIE ID lookup (read-only), on request", lookedUpAtUnix: Math.floor(ctx.identities.at / 1000), tookMs: ctx.identities.ms, note: "A name is evidence about a wallet, not about a person." } : null,
    limitations: integrity.limitations,
  };
}

/** JSON with every bigint written as a decimal string, two-space indented. */
export const reportJson = (r: Report) => JSON.stringify(r, (_, x) => (typeof x === "bigint" ? x.toString() : x), 2);

// ---------------------------------------------------------------------------------------------------------------- CSV

/**
 * One CSV cell. Text is quoted when it holds a comma, quote or line break, and a cell that a spreadsheet would read as a formula (it begins
 * with =, +, -, @, tab or carriage return) is made inert with a leading apostrophe. Numbers and bigints the code itself produced are
 * written as digits: they are never user text.
 */
export function csvCell(v: string | number | bigint | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  let s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (cells: (string | number | bigint | boolean | null | undefined)[]) => cells.map(csvCell).join(",");

export const ACTIVATION_COLUMNS = ["programme_id", "merchant", "qie_id", "first_invoice_id", "first_paid_at_unix", "first_paid_at_iso", "first_amount", "first_payer", "first_tx", "activating_invoice_id", "activated_at_unix", "activated_at_iso", "activating_amount", "activating_payer", "activating_tx", "required_interval_seconds", "actual_interval_seconds", "same_payer", "token_decimals"] as const;

/** One row per activated merchant: the two payments that activated it, with transactions. Amounts are base units. */
export function activationCsv(r: Report): string {
  const lines = [row([...ACTIVATION_COLUMNS])];
  for (const a of r.activations) {
    lines.push(row([r.programme.id, a.merchant, a.qieId ?? "", a.firstInvoiceId, a.firstPaidAt, a.firstPaidAtIso, a.firstAmount, a.firstPayer, a.firstTx?.hash ?? "", a.activatingInvoiceId, a.activatedAt, a.activatedAtIso, a.activatingAmount, a.activatingPayer, a.activatingTx?.hash ?? "", a.requiredIntervalSeconds, a.actualIntervalSeconds, a.samePayer, r.token.decimals]));
  }
  return lines.join("\r\n") + "\r\n";
}

export const PAYMENT_COLUMNS = ["programme_id", "invoice_id", "role", "merchant", "merchant_qie_id", "payer", "amount", "paid_at_unix", "paid_at_iso", "tx", "token_decimals"] as const;

/** One row per qualifying payment (a wallet's first payment and its activating payment). */
export function paymentsCsv(r: Report): string {
  const lines = [row([...PAYMENT_COLUMNS])];
  for (const p of r.qualifyingPayments) lines.push(row([r.programme.id, p.invoiceId, p.role, p.merchant, p.merchantQieId ?? "", p.payer, p.amount, p.paidAtUnix, p.paidAtIso, p.tx?.hash ?? "", r.token.decimals]));
  return lines.join("\r\n") + "\r\n";
}

// ----------------------------------------------------------------------------------------------- verifying an export

/**
 * What a check established, in words that say how far it went:
 *   verified        compared with the blockchain and equal
 *   consistent      checked against the rest of the file only (nothing outside it was consulted)
 *   mismatch        compared and different, or impossible
 *   not-checked     this tool does not check it
 *   unavailable     it could have been checked but the chain could not be read
 *   incomplete      checked in part: a bound was reached
 */
export type Outcome = "verified" | "consistent" | "mismatch" | "not-checked" | "unavailable" | "incomplete";
export const OUTCOME_LABEL: Record<Outcome, string> = { verified: "Verified", consistent: "Internally consistent", mismatch: "Mismatch", "not-checked": "Not checked", unavailable: "Unavailable", incomplete: "Incomplete" };
/** A: the document. B: immutable policy. C: financial arithmetic. D: financial state at the snapshot block. E: activation and payment evidence. F: derived figures. */
export type Category = "A" | "B" | "C" | "D" | "E" | "F";
export const CATEGORY_LABEL: Record<Category, string> = { A: "The document", B: "Immutable programme terms", C: "Financial arithmetic", D: "Financial state at the snapshot block", E: "Activation and payment evidence", F: "Derived figures" };
export type FileCheck = { id: string; category: Category; label: string; outcome: Outcome; detail: string; /** Set on checks that consulted the chain. */ onChain?: boolean };

const isAddr = (x: unknown): x is Address => typeof x === "string" && /^0x[0-9a-fA-F]{40}$/.test(x);
const isHash = (x: unknown): x is Hex => typeof x === "string" && /^0x[0-9a-fA-F]{64}$/.test(x);
const isUint = (x: unknown): x is string => typeof x === "string" && /^\d+$/.test(x);
const sameAddr = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();
const TIER_STATES = ["unmet", "earned", "claimed", "refunded"] as const;

/** A check that passed on the file alone (an A, B, C or F check) is internally consistent; one that was compared with the chain is verified. */
export const isGood = (o: Outcome) => o === "verified" || o === "consistent";

/**
 * Checks an evidence export on its own, with no network. What this can establish is limited and is labelled that way:
 *   A  the file parses, is of a version this code knows, and has well-formed terms, roster and hash;
 *   B  the policy hash recomputes from the chain id, contract, programme id, terms and roster *in the file* (consistent, not yet verified);
 *   C  the money adds up, and the tier states explain it (the contract's own escrow rules);
 *   F  the intervals and counts that can be recomputed from the records in the file are right.
 * Nothing here says the figures are what the chain held: that is `checkAgainstChain`.
 */
export function verifyReportFile(text: string): { checks: FileCheck[]; ok: boolean; report?: any } {
  const checks: FileCheck[] = [];
  const add = (id: string, category: Category, label: string, outcome: Outcome, detail: string) => checks.push({ id, category, label, outcome, detail });
  const done = (report?: any) => ({ checks, ok: checks.length > 0 && !checks.some((c) => c.outcome === "mismatch") && checks.filter((c) => c.category !== "F").every((c) => isGood(c.outcome)), report });
  let r: any;
  try { r = JSON.parse(text); } catch { add("parse", "A", "The file is JSON", "mismatch", "It could not be parsed."); return done(); }
  add("parse", "A", "The file is JSON", "consistent", "It parsed.");
  if (r?.schema !== REPORT_SCHEMA) { add("schema", "A", "Evidence file of a known version", "mismatch", `Expected ${REPORT_SCHEMA}, found ${String(r?.schema).slice(0, 40)}.`); return done(r); }
  add("schema", "A", "Evidence file of a known version", "consistent", REPORT_SCHEMA);

  const p = r.programme, term = p?.terms;
  const shaped = r.chain && Number.isInteger(r.chain.id) && isAddr(r.contract?.address) && isUint(p?.id) && isAddr(p?.funder) && isAddr(p?.beneficiary)
    && term && Number.isInteger(term.startUnix) && Number.isInteger(term.endUnix) && Number.isInteger(term.minGapSeconds) && isUint(term.minAmount)
    && Number.isInteger(term.tier1?.threshold) && isUint(term.tier1?.amount) && Number.isInteger(term.tier2?.threshold) && isUint(term.tier2?.amount)
    && Array.isArray(p?.roster) && p.roster.length >= 3 && p.roster.every(isAddr) && isHash(p?.policy?.hash);
  if (!shaped) { add("shape", "A", "Terms, roster and hash are present and well formed", "mismatch", "A required field is missing or malformed."); return done(r); }
  add("shape", "A", "Terms, roster and hash are present and well formed", "consistent", `${p.roster.length} wallets in the roster.`);

  let recomputed: Hex | undefined;
  try {
    recomputed = policyHashOf({
      chainId: r.chain.id, contract: r.contract.address, programId: BigInt(p.id),
      terms: { funder: p.funder, beneficiary: p.beneficiary, start: BigInt(term.startUnix), end: BigInt(term.endUnix), minGap: BigInt(term.minGapSeconds), minAmount: BigInt(term.minAmount), threshold1: term.tier1.threshold, amount1: BigInt(term.tier1.amount), threshold2: term.tier2.threshold, amount2: BigInt(term.tier2.amount) },
      roster: p.roster,
    });
  } catch { /* out of range for the encoding */ }
  const hashLabel = "The policy hash recomputes from the terms and roster in the file";
  if (!recomputed) add("hash", "B", hashLabel, "not-checked", "A value in the file is out of range for the policy encoding.");
  else if (recomputed.toLowerCase() === String(p.policy.hash).toLowerCase()) add("hash", "B", hashLabel, "consistent", `Recomputed ${recomputed}. This shows the file agrees with itself; it takes a comparison with the chain to show it is the programme on chain.`);
  else add("hash", "B", hashLabel, "mismatch", `The file says ${p.policy.hash}; recomputing from the terms and roster it contains gives ${recomputed}. Do not rely on this file.`);

  const m = r.state?.money;
  const moneyLabel = "The money adds up: deposited is both rewards, and its parts account for all of it";
  if (m && [m.deposited, m.earnedUnclaimed, m.locked, m.claimed, m.refunded, m.remaining].every(isUint)) {
    const dep = BigInt(m.deposited), earned = BigInt(m.earnedUnclaimed), locked = BigInt(m.locked), claimed = BigInt(m.claimed), refunded = BigInt(m.refunded), remaining = BigInt(m.remaining);
    const committed = BigInt(term.tier1.amount) + BigInt(term.tier2.amount);
    const problems: string[] = [];
    if (dep !== committed) problems.push(`deposited ${dep} is not the two rewards (${committed})`);
    if (earned + locked + claimed + refunded !== dep) problems.push(`earned + locked + claimed + refunded is ${earned + locked + claimed + refunded}, not ${dep}`);
    if (remaining !== earned + locked) problems.push(`remaining ${remaining} is not earned + locked (${earned + locked})`);
    if (dep >= claimed + refunded ? remaining !== dep - claimed - refunded : true) problems.push(`remaining ${remaining} is not deposited − claimed − refunded`);
    if (claimed + refunded > dep) problems.push("more has left escrow than was deposited");
    add("money", "C", moneyLabel, problems.length ? "mismatch" : "consistent", problems.length ? problems.join("; ") + "." : `${dep} = ${term.tier1.amount} + ${term.tier2.amount}; earned + locked + claimed + refunded = ${dep}; remaining ${remaining} = earned + locked = deposited − claimed − refunded.`);
  } else add("money", "C", moneyLabel, "not-checked", "The file has no complete money section.");

  // The tier states say which of the two rewards is earned, still locked, claimed or refunded: the contract's escrow() is exactly that sum.
  const ts = r.state?.tiers;
  const tierLabel = "The tier states explain the money";
  if (m && Array.isArray(ts) && ts.length === 2 && ts.every((t: any) => TIER_STATES.includes(t?.state)) && [m.earnedUnclaimed, m.locked, m.claimed, m.refunded].every(isUint)) {
    const amt = [BigInt(term.tier1.amount), BigInt(term.tier2.amount)];
    const want = { earnedUnclaimed: 0n, locked: 0n, claimed: 0n, refunded: 0n };
    ts.forEach((t: any, i: number) => { want[({ unmet: "locked", earned: "earnedUnclaimed", claimed: "claimed", refunded: "refunded" } as const)[t.state as typeof TIER_STATES[number]]] += amt[i]; });
    const bad = (Object.keys(want) as (keyof typeof want)[]).filter((k) => want[k] !== BigInt(m[k]));
    add("money-tiers", "C", tierLabel, bad.length ? "mismatch" : "consistent", bad.length ? `With tiers ${ts.map((t: any) => t.state).join(" and ")}, ${bad.map((k) => `${k} should be ${want[k]} and the file says ${m[k]}`).join("; ")}.` : `Tiers ${ts.map((t: any) => t.state).join(" and ")} account for earned ${m.earnedUnclaimed}, locked ${m.locked}, claimed ${m.claimed}, refunded ${m.refunded}.`);
  } else add("money-tiers", "C", tierLabel, "not-checked", "The file has no complete tier states.");

  // F and E-internal: what can be recomputed from the records in the file.
  const acts: any[] | undefined = Array.isArray(r.activations) ? r.activations : undefined;
  const actLabel = "Activation records agree with the programme's own rule";
  if (acts && acts.every((a) => a && isAddr(a.merchant) && Number.isInteger(a.firstPaidAt) && Number.isInteger(a.activatedAt) && isUint(a.firstAmount) && isUint(a.activatingAmount) && isUint(a.firstInvoiceId) && isUint(a.activatingInvoiceId))) {
    const bad: string[] = [];
    const seen = new Set<string>();
    for (const a of acts) {
      const who = String(a.merchant).slice(0, 8);
      if (!p.roster.some((x: string) => sameAddr(x, a.merchant))) bad.push(`${who} is not in the roster`);
      if (seen.has(String(a.merchant).toLowerCase())) bad.push(`${who} is listed twice`);
      seen.add(String(a.merchant).toLowerCase());
      if (a.activatedAt - a.firstPaidAt !== a.actualIntervalSeconds) bad.push(`${who}: the stated interval is not the difference between its two times`);
      if (a.requiredIntervalSeconds !== term.minGapSeconds) bad.push(`${who}: the required interval is not the programme's`);
      if (a.activatedAt - a.firstPaidAt < term.minGapSeconds) bad.push(`${who}: the second payment came before the required interval`);
      if (a.firstInvoiceId === a.activatingInvoiceId) bad.push(`${who}: one invoice cannot be both payments`);
      if (BigInt(a.firstAmount) < BigInt(term.minAmount) || BigInt(a.activatingAmount) < BigInt(term.minAmount)) bad.push(`${who}: a payment is below the minimum`);
      if (a.firstPaidAt < term.startUnix || a.activatedAt >= term.endUnix) bad.push(`${who}: a payment is outside the programme window`);
    }
    add("activations-internal", "E", actLabel, bad.length ? "mismatch" : "consistent", bad.length ? bad.join("; ") + "." : `${acts.length} activation record${acts.length === 1 ? "" : "s"} satisfy the interval, minimum, window and roster rules. They are not yet compared with the chain.`);
    const thresholdOk = typeof r.state?.activatedWallets === "number" ? r.state.activatedWallets === acts.length : undefined;
    const states = (r.state?.tiers ?? []).map((t: any) => t?.state);
    // Earned or claimed means the threshold was reached; unmet or refunded (a refund is only possible for a tier that was never earned) means it was not.
    const earnedTier = (n: number, thr: number) => { const st = states[n - 1]; return st === "earned" || st === "claimed" ? acts.length >= thr : st === "unmet" || st === "refunded" ? acts.length < thr : true; };
    const derivedBad: string[] = [];
    if (thresholdOk === false) derivedBad.push(`the file says ${r.state.activatedWallets} activated wallets and lists ${acts.length} activation records`);
    if (!earnedTier(1, term.tier1.threshold)) derivedBad.push("tier 1's state does not follow from the number of activations");
    if (!earnedTier(2, term.tier2.threshold)) derivedBad.push("tier 2's state does not follow from the number of activations");
    const pays: any[] = Array.isArray(r.qualifyingPayments) ? r.qualifyingPayments : [];
    const payers = new Set(pays.map((q) => String(q.payer).toLowerCase()));
    if (typeof r.integrity?.distinctPayers === "number" && pays.length > 0 && r.integrity.distinctPayers !== payers.size) derivedBad.push(`the file says ${r.integrity.distinctPayers} distinct payers; its payments have ${payers.size}`);
    add("derived", "F", "Counts and tier states that follow from the records in the file", derivedBad.length ? "mismatch" : "consistent", derivedBad.length ? derivedBad.join("; ") + "." : "The activated-wallet count, the tier states and the distinct-payer count follow from the records. The other derived figures (concentration, timing, exposure) are reported as the file states them and are not recomputed here.");
  } else add("activations-internal", "E", actLabel, "not-checked", "The file has no complete activation records.");
  return done(r);
}

export type ChainSnapshot = { terms: PolicyTerms; roster: readonly Address[]; policyHash: Hex; chainId: number; contract: Address; programId: bigint };

/** Compares the immutable fields of a file with the contract. Differences are failures; state moving on is not (it is not compared here at all). */
export function compareWithChain(r: any, c: ChainSnapshot | undefined): FileCheck[] {
  const label = "Terms, roster and policy hash agree with the chain";
  if (!c) return [{ id: "chain", category: "B", label, outcome: "unavailable", detail: "The chain could not be read, so the file's terms were not compared with it.", onChain: true }];
  const p = r.programme, t = p.terms;
  const diffs: string[] = [];
  if (r.chain.id !== c.chainId) diffs.push("chain id");
  if (!sameAddr(r.contract.address, c.contract)) diffs.push("contract");
  if (BigInt(p.id) !== c.programId) diffs.push("programme id");
  if (!sameAddr(p.funder, c.terms.funder)) diffs.push("funder");
  if (!sameAddr(p.beneficiary, c.terms.beneficiary)) diffs.push("beneficiary");
  if (BigInt(t.startUnix) !== c.terms.start || BigInt(t.endUnix) !== c.terms.end || BigInt(t.minGapSeconds) !== c.terms.minGap) diffs.push("window or interval");
  if (BigInt(t.minAmount) !== c.terms.minAmount) diffs.push("minimum amount");
  if (t.tier1.threshold !== c.terms.threshold1 || BigInt(t.tier1.amount) !== c.terms.amount1 || t.tier2.threshold !== c.terms.threshold2 || BigInt(t.tier2.amount) !== c.terms.amount2) diffs.push("tiers");
  if (p.roster.length !== c.roster.length || p.roster.some((a: string, i: number) => !sameAddr(a, c.roster[i]))) diffs.push("roster");
  if (!sameAddr(p.policy.hash, c.policyHash)) diffs.push("policy hash");
  return [{ id: "chain", category: "B", label, outcome: diffs.length === 0 ? "verified" : "mismatch", detail: diffs.length === 0 ? "Chain, contract, programme id, funder, beneficiary, window, interval, minimum, tiers, the ordered roster and the policy hash all equal what the contract stores (these cannot change after funding)." : `These differ from the contract: ${diffs.join(", ")}.`, onChain: true }];
}

// ---------------------------------------------------------------------------------------------- checking against the chain

/** What the checker needs from the chain. The page supplies one built on the RPC; tests supply a scripted one. */
export interface EvidenceChain {
  /** The Footfall contract this reader is bound to. */
  contract: Address;
  /** Contract state at `blockNumber` (the latest when omitted). Rejects when the node cannot answer for that block (for example, state pruned). */
  stateAt(programId: bigint, blockNumber?: bigint): Promise<ChainState>;
  /** A transaction receipt, or undefined when the node knows no such transaction. Rejects when the node cannot be asked. */
  receipt(hash: Hash): Promise<{ status: "success" | "reverted"; blockNumber: bigint; logs: { address: string; topics: readonly Hex[]; data: Hex }[] } | undefined>;
}

/** Receipts read per file. The contract allows 50 wallets, so a full activation list has up to 100; the rest are reported as not checked. */
export const MAX_RECEIPT_CHECKS = 40;

type Claim = { hash: string; what: string; expect: { event: string; match: (args: Record<string, unknown>) => boolean } };

function claimsOf(r: any): Claim[] {
  const pid = BigInt(r.programme.id);
  const out: Claim[] = [];
  const paid = (invoiceId: string, merchant: string, payer?: string, amount?: string) => (a: Record<string, unknown>) =>
    a.programId === pid && a.invoiceId === BigInt(invoiceId) && sameAddr(a.merchant, merchant) && (payer === undefined || sameAddr(a.payer, payer)) && (amount === undefined || a.amount === BigInt(amount));
  for (const a of r.activations ?? []) {
    if (a.firstTx?.hash) out.push({ hash: a.firstTx.hash, what: `first payment of ${String(a.merchant).slice(0, 8)}`, expect: { event: "InvoicePaid", match: paid(a.firstInvoiceId, a.merchant, a.firstPayer, a.firstAmount) } });
    if (a.activatingTx?.hash) out.push({ hash: a.activatingTx.hash, what: `activating payment of ${String(a.merchant).slice(0, 8)}`, expect: { event: "InvoicePaid", match: paid(a.activatingInvoiceId, a.merchant, a.activatingPayer, a.activatingAmount) } });
  }
  for (const c of r.state?.claimedTx ?? []) if (c?.hash) out.push({ hash: c.hash, what: `claim of tier ${c.tier}`, expect: { event: "Claimed", match: (a) => a.programId === pid && Number(a.tier) === Number(c.tier) && isUint(c.amount) && a.amount === BigInt(c.amount) } });
  for (const c of r.state?.refundedTx ?? []) if (c?.hash) out.push({ hash: c.hash, what: `refund of tier ${c.tier}`, expect: { event: "Refunded", match: (a) => a.programId === pid && Number(a.tier) === Number(c.tier) && isUint(c.amount) && a.amount === BigInt(c.amount) } });
  if (r.state?.creationTx?.hash) out.push({ hash: r.state.creationTx.hash, what: "creation", expect: { event: "ProgramCreated", match: (a) => a.programId === pid && sameAddr(a.policyHash, r.programme.policy.hash) } });
  return out;
}

/**
 * Compares a file that passed its own checks with the blockchain, category by category, and says for each how far the comparison went.
 *   B  immutable terms and roster, against the programme as it is stored now (they cannot change);
 *   D  the money, tier states and activated count, against the contract's state **at the report's snapshot block** and never against the present;
 *   E  each activation record and qualifying payment against the merchant and invoice records at that block, and each transaction reference
 *      against its receipt (a bounded number), so a reference that points at nothing, or at something else, is a mismatch.
 * Whatever cannot be read is labelled unavailable, never passed.
 */
export async function checkAgainstChain(r: any, chain: EvidenceChain): Promise<FileCheck[]> {
  const out: FileCheck[] = [];
  const pid = BigInt(r.programme.id);
  const snapBlock = isUint(r.snapshot?.blockNumber) ? BigInt(r.snapshot.blockNumber) : undefined;
  const NO_HISTORY = "Historical financial state not independently verified.";

  // B: immutable terms, from the latest state
  let latest: ChainState | undefined;
  try { latest = await chain.stateAt(pid); } catch { latest = undefined; }
  out.push(...compareWithChain(r, latest && { terms: latest.program.terms, roster: latest.roster, policyHash: latest.program.policyHash, chainId: latest.snapshot.chainId, contract: chain.contract, programId: latest.id }));
  if (!latest || out[0].outcome === "mismatch") {
    const why = !latest ? "The chain could not be read." : "The file's terms are not this programme's, so nothing else in it can be compared.";
    for (const [id, category, label] of [["financial-state", "D", "Financial state at the snapshot block"], ["activation-records", "E", "Activation records agree with the contract"], ["transactions", "E", "Transaction references match their receipts"]] as const) out.push({ id, category, label, outcome: !latest ? "unavailable" : "not-checked", detail: `${why} ${id === "financial-state" ? NO_HISTORY : "Not independently checked."}`, onChain: true });
    return out;
  }

  // D: state at the snapshot block
  let hist: ChainState | undefined;
  if (snapBlock !== undefined) { try { hist = await chain.stateAt(pid, snapBlock); } catch { hist = undefined; } }
  const dLabel = "Money, tiers and activated wallets equal the contract's state at the snapshot block";
  if (snapBlock === undefined) out.push({ id: "financial-state", category: "D", label: dLabel, outcome: "not-checked", detail: `The file names no snapshot block. ${NO_HISTORY}`, onChain: true });
  else if (!hist) out.push({ id: "financial-state", category: "D", label: dLabel, outcome: "unavailable", detail: `The node could not answer for block ${snapBlock} (public nodes often keep only recent state). ${NO_HISTORY} The money is not compared with the present, because balances legitimately move on.`, onChain: true });
  else {
    const m = r.state.money, e = hist.escrow, bad: string[] = [];
    for (const [k, v] of [["deposited", e.deposited], ["earnedUnclaimed", e.earned], ["locked", e.locked], ["claimed", e.claimed], ["refunded", e.refunded], ["remaining", e.remaining]] as const) if (!isUint(m?.[k]) || BigInt(m[k]) !== v) bad.push(`${k}: file ${m?.[k]}, chain ${v}`);
    (r.state.tiers ?? []).forEach((t: any, i: number) => { if (t?.state !== TIER_STATES[hist!.tiers[i]]) bad.push(`tier ${i + 1}: file ${t?.state}, chain ${TIER_STATES[hist!.tiers[i]]}`); });
    if (r.state.activatedWallets !== hist.program.activatedCount) bad.push(`activated wallets: file ${r.state.activatedWallets}, chain ${hist.program.activatedCount}`);
    out.push({ id: "financial-state", category: "D", label: dLabel, outcome: bad.length ? "mismatch" : "verified", detail: bad.length ? `At block ${snapBlock} the contract says otherwise: ${bad.join("; ")}.` : `Equal at block ${snapBlock}. (Later movements of the same money are not a difference and are not compared.)`, onChain: true });
  }

  // E: activation records
  const basis = hist ?? latest, atBlock = hist ? `block ${snapBlock}` : "the latest block (activation records do not change once written)";
  const snapTime = hist ? hist.snapshot.timestamp : undefined;
  const aLabel = "Activation records agree with the contract";
  {
    const bad: string[] = [];
    const acts: any[] = Array.isArray(r.activations) ? r.activations : [];
    for (const a of acts) {
      const who = String(a.merchant).slice(0, 8);
      const m = basis.merchants.find((x) => sameAddr(x.address, a.merchant));
      if (!m || !m.activated) { bad.push(`${who} is not activated at ${atBlock}`); continue; }
      if (m.firstInvoiceId !== BigInt(a.firstInvoiceId) || m.activationInvoiceId !== BigInt(a.activatingInvoiceId)) bad.push(`${who}: different invoices`);
      if (m.firstPaidAt !== BigInt(a.firstPaidAt) || m.activatedAt !== BigInt(a.activatedAt)) bad.push(`${who}: different times`);
      if (snapTime !== undefined && Number(m.activatedAt) > snapTime) bad.push(`${who}: activated after the snapshot`);
      for (const [iid, payer, amount, key] of [[m.firstInvoiceId, a.firstPayer, a.firstAmount, "first"], [m.activationInvoiceId, a.activatingPayer, a.activatingAmount, "activating"]] as const) {
        const inv = basis.essential.get(iid);
        if (!inv) { bad.push(`${who}: ${key} invoice not readable`); continue; }
        if (!inv.paid || !sameAddr(inv.merchant, a.merchant)) bad.push(`${who}: ${key} invoice is not a paid invoice of this merchant`);
        else if (!sameAddr(inv.payer, payer)) bad.push(`${who}: ${key} payer differs (chain ${inv.payer})`);
        else if (inv.amount !== BigInt(amount)) bad.push(`${who}: ${key} amount differs (chain ${inv.amount})`);
      }
    }
    const activatedOnChain = basis.merchants.filter((m) => m.activated).map((m) => m.address.toLowerCase());
    const listed = new Set(acts.map((a) => String(a.merchant).toLowerCase()));
    const missing = hist ? activatedOnChain.filter((x) => !listed.has(x)) : [];
    if (missing.length) bad.push(`${missing.length} wallet${missing.length === 1 ? "" : "s"} activated at the snapshot ${missing.length === 1 ? "is" : "are"} missing from the file`);
    for (const q of Array.isArray(r.qualifyingPayments) ? r.qualifyingPayments : []) {
      const inv = isUint(q.invoiceId) ? basis.essential.get(BigInt(q.invoiceId)) : undefined;
      if (!inv) continue; // not a first or activating payment of an activated wallet at this block: nothing to compare with
      if (!inv.paid || !sameAddr(inv.payer, q.payer) || !sameAddr(inv.merchant, q.merchant) || !isUint(q.amount) || inv.amount !== BigInt(q.amount)) bad.push(`payment ${q.invoiceId}: payer, merchant or amount differs from the contract`);
    }
    out.push({ id: "activation-records", category: "E", label: aLabel, outcome: bad.length ? "mismatch" : "verified", detail: bad.length ? bad.join("; ") + "." : `${acts.length} record${acts.length === 1 ? "" : "s"}: merchants, invoice ids, payers, amounts and times equal the contract's records at ${atBlock}${hist ? ", and no activated wallet is missing" : ""}.`, onChain: true });
  }

  // E: transaction references
  const tLabel = "Transaction references match their receipts";
  {
    const claims = claimsOf(r);
    const distinct = claims.filter((c, i) => claims.findIndex((d) => d.hash.toLowerCase() === c.hash.toLowerCase() && d.expect.event === c.expect.event && d.what === c.what) === i);
    const todo = distinct.slice(0, MAX_RECEIPT_CHECKS);
    const bad: string[] = []; let unavailable = 0, checked = 0;
    for (const c of todo) {
      if (!isHash(c.hash)) { bad.push(`${c.what}: not a transaction hash`); continue; }
      let rc;
      try { rc = await chain.receipt(c.hash); } catch { unavailable++; continue; }
      checked++;
      if (!rc) { bad.push(`${c.what}: no such transaction`); continue; }
      if (rc.status !== "success") { bad.push(`${c.what}: the transaction reverted`); continue; }
      if (snapBlock !== undefined && rc.blockNumber > snapBlock && c.expect.event !== "Claimed" && c.expect.event !== "Refunded") bad.push(`${c.what}: mined after the snapshot block`);
      const found = rc.logs.some((l) => {
        if (!sameAddr(l.address, r.contract.address)) return false;
        try { const d = decodeEventLog({ abi: footfallAbi, data: l.data, topics: [...l.topics] as [Hex, ...Hex[]] }); return d.eventName === c.expect.event && c.expect.match((d.args ?? {}) as Record<string, unknown>); } catch { return false; }
      });
      if (!found) bad.push(`${c.what}: the transaction has no matching ${c.expect.event} from this contract`);
    }
    const skipped = distinct.length - todo.length;
    const outcome: Outcome = bad.length ? "mismatch" : distinct.length === 0 ? "not-checked" : unavailable === todo.length ? "unavailable" : unavailable > 0 || skipped > 0 ? "incomplete" : "verified";
    out.push({ id: "transactions", category: "E", label: tLabel, outcome, onChain: true, detail: bad.length ? bad.join("; ") + "." : distinct.length === 0 ? "The file carries no transaction references." : `${checked} of ${distinct.length} receipt${distinct.length === 1 ? "" : "s"} read${unavailable ? `; ${unavailable} could not be read (not independently checked)` : ""}${skipped ? `; ${skipped} beyond the limit of ${MAX_RECEIPT_CHECKS} per file were not checked` : ""}. ${outcome === "verified" ? "Each exists, succeeded, and emitted the event the file attributes to it from this contract." : "Those not read are not independently checked."}` });
  }
  return out;
}

/** The sentence under the checks. Says only what the outcomes establish. */
export function verdictOf(checks: FileCheck[]): { tone: "bad" | "partial" | "scoped"; text: string } {
  if (checks.some((c) => c.outcome === "mismatch")) return { tone: "bad", text: "At least one check found a difference. Do not rely on this file until it is explained." };
  const by = (id: string) => checks.find((c) => c.id === id)?.outcome;
  const fileOk = checks.filter((c) => c.onChain !== true).every((c) => isGood(c.outcome) || c.category === "F");
  if (!fileOk) return { tone: "partial", text: "The file is incomplete or could not be fully checked. Do not rely on it." };
  if (by("chain") === undefined) return { tone: "partial", text: "The file is well formed and agrees with itself: its policy hash recomputes from its own terms and its financial arithmetic adds up. That does not yet show it describes the programme on chain. Compare it with the chain." };
  if (by("chain") !== "verified") return { tone: "partial", text: "The chain could not be read, so the file was not compared with it. It is internally consistent only." };
  const rest = ["financial-state", "activation-records", "transactions"].map(by);
  const all = rest.every((o) => o === "verified");
  return { tone: "scoped", text: `Immutable programme terms and roster agree with the blockchain. Financial arithmetic has been checked for internal consistency. Other evidence is independently verified only where explicitly indicated.${all ? "" : " Parts of the evidence could not be compared with the chain; those are marked Unavailable, Incomplete or Not checked above and should not be treated as verified."}` };
}
