import { expect } from "chai";
import { ACTIVATION_COLUMNS, PAYMENT_COLUMNS, REPORT_SCHEMA, activationCsv, buildReport, compareWithChain, csvCell, paymentsCsv, reportJson, verifyReportFile, type ReportContext } from "../web/lib/report";
import { policyHashOf, type PolicyTerms } from "../web/lib/policy";
import type { ProgramView } from "../web/lib/data";

// The evidence export has to be exact (decimal strings, never JSON numbers), safe to open in a spreadsheet, and checkable without trusting
// the page that produced it. These tests build one programme, export it, and then attack the export.

const S = 1_000_000, DAY = 86_400;
const U = (n: number) => BigInt(Math.round(n * 1e6));
const w = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const FUNDER = w(0xf0), BUILDER = w(0xb0), CONTRACT = w(0xc0);
const M = [w(0x11), w(0x12), w(0x13), w(0x14), w(0x15)], P = [w(0xc1), w(0xc2)];
const ctx = (over: Partial<ReportContext> = {}): ReportContext => ({ chain: { id: 1990, name: "QIE Mainnet", explorer: "https://mainnet.qie.digital" }, contract: CONTRACT, token: { address: w(0x7a), symbol: "QUSDC", decimals: 6 }, now: 1_800_000_000_000, ...over });

const terms = (): PolicyTerms => ({ funder: FUNDER, beneficiary: BUILDER, start: BigInt(S), end: BigInt(S + 7 * DAY), minGap: BigInt(DAY), minAmount: U(0.5), threshold1: 2, amount1: U(5), threshold2: 4, amount2: U(20) });
const HASH = policyHashOf({ chainId: 1990, contract: CONTRACT, programId: 1n, terms: terms(), roster: M });

function view(over: { hash?: `0x${string}`; big?: boolean; amount?: bigint } = {}): ProgramView {
  const min = over.amount ?? U(0.5);
  const mk = (id: number, at: number, payer: `0x${string}`, role: "first" | "activation") => ({ invoiceId: BigInt(id), at, amount: min, payer, tx: tx(id), role });
  const pays = [[M[0], mk(1, S, P[0], "first"), mk(2, S + DAY + 60, P[1], "activation")], [M[1], mk(3, S + 100, P[1], "first"), mk(4, S + DAY + 500, P[0], "activation")], [M[2], mk(5, S + 200, P[0], "first")]] as const;
  const merchants = M.map((address, i) => {
    const p = pays[i];
    const first = p?.[1], act = p?.[2];
    return { address, enrolled: true, activated: !!act, firstPaidAt: BigInt(first?.at ?? 0), activatedAt: BigInt(act?.at ?? 0), firstInvoiceId: BigInt(first?.invoiceId ?? 0), activationInvoiceId: BigInt(act?.invoiceId ?? 0), paidCount: p ? p.length - 1 : 0 };
  });
  const timelines = M.map((address, i) => {
    const p = pays[i];
    const marks = p ? p.slice(1) as any[] : [];
    return { address, activated: !!marks.find((m) => m.role === "activation"), firstPaidAt: marks[0]?.at, activatedAt: marks.find((m) => m.role === "activation")?.at, repeatEligibleAt: marks[0] ? marks[0].at + DAY : undefined, marks, paidCount: marks.length, extraCount: 0, hiddenExtras: 0 };
  });
  const events = [
    { name: "ProgramCreated", tx: tx(900), block: 1n, logIndex: 0, time: S - 10, args: { programId: 1n, policyHash: HASH } },
    ...timelines.flatMap((t) => t.marks.map((m: any) => ({ name: "InvoicePaid", tx: m.tx, block: 2n, logIndex: 0, time: m.at, args: { programId: 1n, invoiceId: m.invoiceId, merchant: t.address, payer: m.payer, amount: m.amount } }))),
    { name: "Claimed", tx: tx(901), block: 9n, logIndex: 0, time: S + 8 * DAY, args: { programId: 1n, tier: 1, amount: U(5) } },
  ];
  const t = terms();
  return {
    id: 1n, program: { terms: { ...t, ...(over.big ? { minAmount: 10n ** 30n } : {}) }, rosterSize: 5, activatedCount: 2, policyHash: over.hash ?? HASH },
    roster: M, merchants, timelines, events,
    escrow: { deposited: U(25), earned: 0n, locked: U(20), claimed: U(5), refunded: 0n, remaining: U(20) }, tiers: [2, 0],
    tierEarnedAt: [S + DAY + 500, undefined], start: S, end: S + 7 * DAY, minGap: DAY, chainNow: S + 9 * DAY, chainBlock: 12_345_678n, fetchedAt: 0,
    history: { status: "ready", source: "explorer", complete: true }, rehearsal: false,
  } as unknown as ProgramView;
}

describe("web/lib/report: the evidence export", () => {
  it("states the schema, the snapshot, the chain, the contract and the token, with decimals", () => {
    const r = buildReport(view(), ctx());
    expect(r.schema).to.equal(REPORT_SCHEMA);
    expect(r.snapshot.blockNumber).to.equal("12345678");
    expect(r.chain).to.deep.include({ id: 1990, name: "QIE Mainnet" });
    expect(r.contract.address).to.equal(CONTRACT);
    expect(r.token).to.deep.include({ symbol: "QUSDC", decimals: 6, quantities: "decimal strings of base units" });
    expect(r.generatedAt).to.equal("2027-01-15T08:00:00.000Z");
  });

  it("writes every token quantity as a decimal string and no JSON number can lose a digit", () => {
    const r = buildReport(view({ big: true, amount: 10n ** 30n }), ctx());
    const json = reportJson(r);
    expect(r.programme.terms.minAmount).to.equal("1000000000000000000000000000000");
    expect(r.state.money.deposited).to.equal("25000000");
    expect(JSON.parse(json).programme.terms.minAmount).to.equal("1000000000000000000000000000000");
    // no amount field is a number
    const amounts = [r.programme.terms.minAmount, r.programme.terms.tier1.amount, r.programme.terms.tier2.amount, ...Object.values(r.state.money), ...r.qualifyingPayments.map((p) => p.amount), ...r.activations.flatMap((a) => [a.firstAmount, a.activatingAmount])];
    for (const a of amounts) expect(typeof a).to.equal("string");
    expect(json).to.not.match(/\d+n\b/);
  });

  it("carries the immutable terms, the roster in order and the policy hash with its recomputation outcome", () => {
    const r = buildReport(view(), ctx());
    expect(r.programme.roster).to.deep.equal(M);
    expect(r.programme.terms).to.deep.include({ minGapSeconds: DAY, rosterSize: 5 });
    expect(r.programme.policy.hash).to.equal(HASH);
    expect(r.programme.policy.verification).to.deep.equal({ outcome: "match", recomputed: HASH });
  });

  it("never reports a verified state when the stored hash does not match: the outcome is mismatch", () => {
    const bad = `0x${"22".repeat(32)}` as const;
    const r = buildReport(view({ hash: bad }), ctx());
    expect(r.programme.policy.verification.outcome).to.equal("mismatch");
    expect(r.programme.policy.verification.recomputed).to.equal(HASH);
  });

  it("gives each activated merchant both payments, both payers, the amounts, the times, the required and the actual interval, and the transactions", () => {
    const r = buildReport(view(), ctx());
    expect(r.activations).to.have.length(2);
    const a = r.activations[0];
    expect(a).to.deep.include({ merchant: M[0], firstInvoiceId: "1", activatingInvoiceId: "2", firstPayer: P[0], activatingPayer: P[1], samePayer: false, requiredIntervalSeconds: DAY, actualIntervalSeconds: DAY + 60, firstAmount: "500000", activatingAmount: "500000" });
    expect(a.firstTx?.url).to.equal(`https://mainnet.qie.digital/tx/${tx(1)}`);
    expect(a.activatingTx?.hash).to.equal(tx(2));
    expect(a.firstPaidAtIso).to.equal(new Date(S * 1000).toISOString());
  });

  it("separates what the contract says now (state) from what is derived from events (coverage, metrics, integrity)", () => {
    const r = buildReport(view(), ctx());
    expect(r.state.source).to.match(/contract state \(exact\)/);
    expect(r.derived.source).to.match(/events/);
    expect(r.derived.coverage).to.deep.include({ historyComplete: true, eventSource: "explorer" });
    expect(r.state.claimedTx[0]).to.deep.include({ tier: 1, amount: "5000000", hash: tx(901) });
    expect(r.state.creationTx?.hash).to.equal(tx(900));
  });

  it("includes the integrity observations with their thresholds, no score, and the limitations", () => {
    const r = buildReport(view(), ctx());
    expect(r.integrity.note).to.match(/no score/);
    expect(r.integrity.distinctPayers).to.equal(2);
    expect(r.integrity.thresholds).to.include.keys("immediateSeconds", "clusterWindowSeconds");
    expect(r.integrity.exposure).to.deep.include({ tier1Ratio: "2.5", cumulativeRatio: "6.25", marginalRatio: "10", totalFunding: "25000000" });
    expect(r.limitations.length).to.be.greaterThan(2);
    expect(reportJson(r).toLowerCase()).to.not.match(/"(score|rating|verdict|fraud)/);
  });

  it("includes QIE IDs only when they were looked up, and says when and how long it took", () => {
    expect(buildReport(view(), ctx()).identity).to.equal(null);
    expect(buildReport(view(), ctx()).activations[0].qieId).to.equal(undefined);
    const r = buildReport(view(), ctx({ identities: { names: { [M[0].toLowerCase()]: "shop.qie" }, at: 1_800_000_000_000, ms: 420 } }));
    expect(r.activations[0].qieId).to.equal("shop.qie");
    expect(r.activations[1].qieId).to.equal(null);
    expect(r.identity).to.deep.include({ tookMs: 420 });
  });

  it("is deterministic: the same programme and context give the same bytes", () => {
    expect(reportJson(buildReport(view(), ctx()))).to.equal(reportJson(buildReport(view(), ctx())));
  });
});

describe("web/lib/report: CSV that is safe to open in a spreadsheet", () => {
  it("neutralises cells a spreadsheet would run as formulas", () => {
    for (const hostile of ["=1+1", "+SUM(A1)", "-2+3", "@HYPERLINK(\"http://evil\")", "\t=cmd", "\r=cmd", "=HYPERLINK(\"http://evil\",\"x\")"]) {
      const cell = csvCell(hostile);
      expect(cell.replace(/^"/, "").startsWith("'"), JSON.stringify(hostile)).to.equal(true);
    }
  });

  it("quotes cells with commas, quotes or line breaks, and doubles the quotes", () => {
    expect(csvCell('a,b')).to.equal('"a,b"');
    expect(csvCell('say "hi"')).to.equal('"say ""hi"""');
    expect(csvCell("a\nb")).to.equal('"a\nb"');
    expect(csvCell("plain")).to.equal("plain");
  });

  it("writes numbers, bigints, booleans and empties as themselves, and strips control characters", () => {
    expect(csvCell(12)).to.equal("12");
    expect(csvCell(10n ** 30n)).to.equal("1000000000000000000000000000000");
    expect(csvCell(-5)).to.equal("-5");
    expect(csvCell(true)).to.equal("true");
    expect(csvCell(null)).to.equal("");
    expect(csvCell(undefined)).to.equal("");
    expect(csvCell("a\u0000b\u0007c")).to.equal("abc");
  });

  it("an activation CSV has a header, one row per activated merchant, and exact amounts", () => {
    const csv = activationCsv(buildReport(view(), ctx()));
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).to.equal(ACTIVATION_COLUMNS.join(","));
    expect(lines).to.have.length(3);
    expect(lines[1].split(",")).to.have.length(ACTIVATION_COLUMNS.length);
    expect(lines[1]).to.include(M[0]).and.include("500000").and.include(tx(1));
  });

  it("a QIE ID that tried to be a formula is made inert in the file", () => {
    const evil = buildReport(view(), ctx({ identities: { names: { [M[0].toLowerCase()]: "=cmd|' /C calc'!A0" }, at: 1, ms: 1 } }));
    const csv = activationCsv(evil);
    expect(csv).to.include("'=cmd");
    expect(csv.split("\r\n")[1].split(",")[2].startsWith("\"'=") || csv.split("\r\n")[1].split(",")[2].startsWith("'=")).to.equal(true);
  });

  it("a payments CSV lists every qualifying payment with its role and transaction", () => {
    const csv = paymentsCsv(buildReport(view(), ctx()));
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).to.equal(PAYMENT_COLUMNS.join(","));
    expect(lines).to.have.length(1 + 5); // 2 + 2 + 1
    expect(csv).to.include("first").and.include("activation");
  });
});

describe("web/lib/report: checking an export without trusting its maker", () => {
  const good = () => reportJson(buildReport(view(), ctx()));

  it("a genuine export passes every check on its own", () => {
    const v = verifyReportFile(good());
    expect(v.ok).to.equal(true);
    expect(v.checks.map((c) => c.id)).to.deep.equal(["parse", "schema", "shape", "hash", "money"]);
    expect(v.checks.every((c) => c.outcome === "pass")).to.equal(true);
  });

  it("fails a file that is not JSON, or is not an evidence file of this version", () => {
    expect(verifyReportFile("nope").ok).to.equal(false);
    expect(verifyReportFile("{}").checks.find((c) => c.id === "schema")?.outcome).to.equal("fail");
    expect(verifyReportFile(JSON.stringify({ schema: "footfall.evidence/9" })).ok).to.equal(false);
  });

  it("fails when one term is changed after export: the policy hash no longer recomputes", () => {
    const r = JSON.parse(good());
    r.programme.terms.tier2.amount = "21000000";
    r.state.money.locked = "21000000"; r.state.money.deposited = "26000000";
    const v = verifyReportFile(JSON.stringify(r));
    expect(v.ok).to.equal(false);
    expect(v.checks.find((c) => c.id === "hash")).to.deep.include({ outcome: "fail" });
    expect(v.checks.find((c) => c.id === "hash")?.detail).to.match(/Do not rely on this file/);
  });

  it("fails when the roster order is changed, a wallet is swapped, or the chain or contract is altered", () => {
    for (const edit of [(r: any) => r.programme.roster.reverse(), (r: any) => { r.programme.roster[0] = w(0x99); }, (r: any) => { r.chain.id = 1; }, (r: any) => { r.contract.address = w(0x98); }, (r: any) => { r.programme.id = "2"; }]) {
      const r = JSON.parse(good());
      edit(r);
      const v = verifyReportFile(JSON.stringify(r));
      expect(v.checks.find((c) => c.id === "hash")?.outcome).to.equal("fail");
    }
  });

  it("fails when the money does not add up, even if the hash is untouched", () => {
    const r = JSON.parse(good());
    r.state.money.claimed = "6000000";
    const v = verifyReportFile(JSON.stringify(r));
    expect(v.checks.find((c) => c.id === "hash")?.outcome).to.equal("pass");
    expect(v.checks.find((c) => c.id === "money")?.outcome).to.equal("fail");
    expect(v.ok).to.equal(false);
  });

  it("reports a missing money section as not performed, not as passed", () => {
    const r = JSON.parse(good());
    delete r.state.money;
    const v = verifyReportFile(JSON.stringify(r));
    expect(v.checks.find((c) => c.id === "money")?.outcome).to.equal("not-performed");
    expect(v.ok).to.equal(false);
  });

  it("refuses malformed fields rather than guessing", () => {
    for (const edit of [(r: any) => { r.programme.roster = [w(1)]; }, (r: any) => { r.programme.policy.hash = "0x12"; }, (r: any) => { r.programme.terms.minAmount = 5; }, (r: any) => { r.programme.funder = "nobody"; }]) {
      const r = JSON.parse(good());
      edit(r);
      expect(verifyReportFile(JSON.stringify(r)).checks.find((c) => c.id === "shape")?.outcome).to.equal("fail");
    }
  });

  it("compares a consistent file with the chain: identical immutable fields pass, any difference is named", () => {
    const r = JSON.parse(good());
    const snap = { terms: terms(), roster: M, policyHash: HASH, chainId: 1990, contract: CONTRACT, programId: 1n };
    expect(compareWithChain(r, snap)[0]).to.deep.include({ outcome: "pass" });
    expect(compareWithChain(r, { ...snap, terms: { ...terms(), amount2: U(21) } })[0].detail).to.match(/tiers/);
    expect(compareWithChain(r, { ...snap, roster: [...M].reverse() })[0].detail).to.match(/roster/);
    expect(compareWithChain(r, { ...snap, policyHash: `0x${"33".repeat(32)}` })[0].detail).to.match(/policy hash/);
    expect(compareWithChain(r, undefined)[0].outcome).to.equal("not-performed");
  });

  it("does not treat a state that has moved on as a mismatch: only immutable fields are compared", () => {
    const r = JSON.parse(good());
    r.state.money.claimed = "0"; r.state.activatedWallets = 0;
    expect(compareWithChain(r, { terms: terms(), roster: M, policyHash: HASH, chainId: 1990, contract: CONTRACT, programId: 1n })[0].outcome).to.equal("pass");
  });
});
