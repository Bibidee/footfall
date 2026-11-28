import type { Address, Hash, Hex } from "viem";
import { analyse } from "./analytics";
import type { ProgramView } from "./data";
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
    snapshot: { blockNumber: v.chainBlock === undefined ? null : dec(v.chainBlock), chainTimeUnix: v.chainNow, chainTimeIso: iso(v.chainNow) },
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

export type FileCheck = { id: string; label: string; outcome: "pass" | "fail" | "not-performed"; detail: string };

const isAddr = (x: unknown): x is Address => typeof x === "string" && /^0x[0-9a-fA-F]{40}$/.test(x);
const isHash = (x: unknown): x is Hex => typeof x === "string" && /^0x[0-9a-fA-F]{64}$/.test(x);
const isUint = (x: unknown): x is string => typeof x === "string" && /^\d+$/.test(x);

/**
 * Checks an evidence export on its own, with no network: that it is an evidence file of the version this code knows, that its policy hash
 * recomputes from the chain id, contract, programme id, terms and roster it contains, and that its money adds up. A file that does not
 * parse or has the wrong shape fails; nothing is ever reported as verified that was not recomputed.
 */
export function verifyReportFile(text: string): { checks: FileCheck[]; ok: boolean; report?: any } {
  const checks: FileCheck[] = [];
  const add = (id: string, label: string, outcome: FileCheck["outcome"], detail: string) => checks.push({ id, label, outcome, detail });
  let r: any;
  try { r = JSON.parse(text); } catch { add("parse", "The file is JSON", "fail", "It could not be parsed."); return { checks, ok: false }; }
  add("parse", "The file is JSON", "pass", "It parsed.");
  if (r?.schema !== REPORT_SCHEMA) { add("schema", "Evidence file of a known version", "fail", `Expected ${REPORT_SCHEMA}, found ${String(r?.schema).slice(0, 40)}.`); return { checks, ok: false, report: r }; }
  add("schema", "Evidence file of a known version", "pass", REPORT_SCHEMA);

  const p = r.programme, term = p?.terms;
  const shaped = r.chain && Number.isInteger(r.chain.id) && isAddr(r.contract?.address) && isUint(p?.id) && isAddr(p?.funder) && isAddr(p?.beneficiary)
    && term && Number.isInteger(term.startUnix) && Number.isInteger(term.endUnix) && Number.isInteger(term.minGapSeconds) && isUint(term.minAmount)
    && Number.isInteger(term.tier1?.threshold) && isUint(term.tier1?.amount) && Number.isInteger(term.tier2?.threshold) && isUint(term.tier2?.amount)
    && Array.isArray(p?.roster) && p.roster.length >= 3 && p.roster.every(isAddr) && isHash(p?.policy?.hash);
  if (!shaped) { add("shape", "Terms, roster and hash are present and well formed", "fail", "A required field is missing or malformed."); return { checks, ok: false, report: r }; }
  add("shape", "Terms, roster and hash are present and well formed", "pass", `${p.roster.length} wallets in the roster.`);

  let recomputed: Hex | undefined;
  try {
    recomputed = policyHashOf({
      chainId: r.chain.id, contract: r.contract.address, programId: BigInt(p.id),
      terms: { funder: p.funder, beneficiary: p.beneficiary, start: BigInt(term.startUnix), end: BigInt(term.endUnix), minGap: BigInt(term.minGapSeconds), minAmount: BigInt(term.minAmount), threshold1: term.tier1.threshold, amount1: BigInt(term.tier1.amount), threshold2: term.tier2.threshold, amount2: BigInt(term.tier2.amount) },
      roster: p.roster,
    });
  } catch { /* out of range for the encoding */ }
  if (!recomputed) add("hash", "The policy hash recomputes from the terms in the file", "not-performed", "A value in the file is out of range for the policy encoding.");
  else if (recomputed.toLowerCase() === String(p.policy.hash).toLowerCase()) add("hash", "The policy hash recomputes from the terms in the file", "pass", `Recomputed ${recomputed}.`);
  else add("hash", "The policy hash recomputes from the terms in the file", "fail", `The file says ${p.policy.hash}; recomputing from the terms and roster it contains gives ${recomputed}. Do not rely on this file.`);

  const m = r.state?.money;
  if (m && [m.deposited, m.earnedUnclaimed, m.locked, m.claimed, m.refunded, m.remaining].every(isUint)) {
    const dep = BigInt(m.deposited), sum = BigInt(m.earnedUnclaimed) + BigInt(m.locked) + BigInt(m.claimed) + BigInt(m.refunded);
    const committed = BigInt(term.tier1.amount) + BigInt(term.tier2.amount);
    add("money", "The money adds up: deposited equals both rewards, and its parts account for all of it", dep === committed && sum === dep ? "pass" : "fail", dep === committed && sum === dep ? `${dep} = ${term.tier1.amount} + ${term.tier2.amount}; earned + locked + claimed + refunded = ${sum}.` : `deposited ${dep}, rewards ${committed}, parts ${sum}.`);
  } else add("money", "The money adds up", "not-performed", "The file has no complete money section.");
  return { checks, ok: checks.every((c) => c.outcome === "pass"), report: r };
}

export type ChainSnapshot = { terms: PolicyTerms; roster: readonly Address[]; policyHash: Hex; chainId: number; contract: Address; programId: bigint };

/** Compares a file that passed its own checks with what the chain says now. Differences in terms, roster or hash are failures; state moving on is not. */
export function compareWithChain(r: any, c: ChainSnapshot | undefined): FileCheck[] {
  if (!c) return [{ id: "chain", label: "The file agrees with the chain", outcome: "not-performed", detail: "The chain could not be read, so the file was not compared with it." }];
  const out: FileCheck[] = [];
  const p = r.programme, t = p.terms;
  const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();
  const diffs: string[] = [];
  if (r.chain.id !== c.chainId) diffs.push("chain id");
  if (!same(r.contract.address, c.contract)) diffs.push("contract");
  if (BigInt(p.id) !== c.programId) diffs.push("programme id");
  if (!same(p.funder, c.terms.funder)) diffs.push("funder");
  if (!same(p.beneficiary, c.terms.beneficiary)) diffs.push("beneficiary");
  if (BigInt(t.startUnix) !== c.terms.start || BigInt(t.endUnix) !== c.terms.end || BigInt(t.minGapSeconds) !== c.terms.minGap) diffs.push("window or interval");
  if (BigInt(t.minAmount) !== c.terms.minAmount) diffs.push("minimum amount");
  if (t.tier1.threshold !== c.terms.threshold1 || BigInt(t.tier1.amount) !== c.terms.amount1 || t.tier2.threshold !== c.terms.threshold2 || BigInt(t.tier2.amount) !== c.terms.amount2) diffs.push("tiers");
  if (p.roster.length !== c.roster.length || p.roster.some((a: string, i: number) => !same(a, c.roster[i]))) diffs.push("roster");
  if (!same(p.policy.hash, c.policyHash)) diffs.push("policy hash");
  out.push({ id: "chain", label: "Terms, roster and policy hash agree with the chain", outcome: diffs.length === 0 ? "pass" : "fail", detail: diffs.length === 0 ? "Every immutable field in the file equals what the contract stores." : `These differ from the contract: ${diffs.join(", ")}.` });
  return out;
}
