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
    expect(v.checks.map((c) => c.id)).to.deep.equal(["parse", "schema", "shape", "hash", "money", "money-tiers", "activations-internal", "derived"]);
    expect(v.checks.every((c) => c.outcome === "consistent")).to.equal(true);
  });

  it("fails a file that is not JSON, or is not an evidence file of this version", () => {
    expect(verifyReportFile("nope").ok).to.equal(false);
    expect(verifyReportFile("{}").checks.find((c) => c.id === "schema")?.outcome).to.equal("mismatch");
    expect(verifyReportFile(JSON.stringify({ schema: "footfall.evidence/9" })).ok).to.equal(false);
  });

  it("fails when one term is changed after export: the policy hash no longer recomputes", () => {
    const r = JSON.parse(good());
    r.programme.terms.tier2.amount = "21000000";
    r.state.money.locked = "21000000"; r.state.money.deposited = "26000000";
    const v = verifyReportFile(JSON.stringify(r));
    expect(v.ok).to.equal(false);
    expect(v.checks.find((c) => c.id === "hash")).to.deep.include({ outcome: "mismatch" });
    expect(v.checks.find((c) => c.id === "hash")?.detail).to.match(/Do not rely on this file/);
  });

  it("fails when the roster order is changed, a wallet is swapped, or the chain or contract is altered", () => {
    for (const edit of [(r: any) => r.programme.roster.reverse(), (r: any) => { r.programme.roster[0] = w(0x99); }, (r: any) => { r.chain.id = 1; }, (r: any) => { r.contract.address = w(0x98); }, (r: any) => { r.programme.id = "2"; }]) {
      const r = JSON.parse(good());
      edit(r);
      const v = verifyReportFile(JSON.stringify(r));
      expect(v.checks.find((c) => c.id === "hash")?.outcome).to.equal("mismatch");
    }
  });

  it("fails when the money does not add up, even if the hash is untouched", () => {
    const r = JSON.parse(good());
    r.state.money.claimed = "6000000";
    const v = verifyReportFile(JSON.stringify(r));
    expect(v.checks.find((c) => c.id === "hash")?.outcome).to.equal("consistent");
    expect(v.checks.find((c) => c.id === "money")?.outcome).to.equal("mismatch");
    expect(v.ok).to.equal(false);
  });

  it("reports a missing money section as not performed, not as passed", () => {
    const r = JSON.parse(good());
    delete r.state.money;
    const v = verifyReportFile(JSON.stringify(r));
    expect(v.checks.find((c) => c.id === "money")?.outcome).to.equal("not-checked");
    expect(v.ok).to.equal(false);
  });

  it("refuses malformed fields rather than guessing", () => {
    for (const edit of [(r: any) => { r.programme.roster = [w(1)]; }, (r: any) => { r.programme.policy.hash = "0x12"; }, (r: any) => { r.programme.terms.minAmount = 5; }, (r: any) => { r.programme.funder = "nobody"; }]) {
      const r = JSON.parse(good());
      edit(r);
      expect(verifyReportFile(JSON.stringify(r)).checks.find((c) => c.id === "shape")?.outcome).to.equal("mismatch");
    }
  });

  it("compares a consistent file with the chain: identical immutable fields pass, any difference is named", () => {
    const r = JSON.parse(good());
    const snap = { terms: terms(), roster: M, policyHash: HASH, chainId: 1990, contract: CONTRACT, programId: 1n };
    expect(compareWithChain(r, snap)[0]).to.deep.include({ outcome: "verified" });
    expect(compareWithChain(r, { ...snap, terms: { ...terms(), amount2: U(21) } })[0].detail).to.match(/tiers/);
    expect(compareWithChain(r, { ...snap, roster: [...M].reverse() })[0].detail).to.match(/roster/);
    expect(compareWithChain(r, { ...snap, policyHash: `0x${"33".repeat(32)}` })[0].detail).to.match(/policy hash/);
    expect(compareWithChain(r, undefined)[0].outcome).to.equal("unavailable");
  });

  it("does not treat a state that has moved on as a mismatch: only immutable fields are compared", () => {
    const r = JSON.parse(good());
    r.state.money.claimed = "0"; r.state.activatedWallets = 0;
    expect(compareWithChain(r, { terms: terms(), roster: M, policyHash: HASH, chainId: 1990, contract: CONTRACT, programId: 1n })[0].outcome).to.equal("verified");
  });
});

// ------------------------------------------------------------------------------------------- checking against the chain (B, D, E)

import { encodeAbiParameters, encodeEventTopics } from "viem";
import { footfallAbi } from "../helper";
import { MAX_RECEIPT_CHECKS, OUTCOME_LABEL, checkAgainstChain, verdictOf, type EvidenceChain, type FileCheck } from "../web/lib/report";
import type { ChainState } from "../web/lib/data";

const SNAP = 12_345_678n;
const HIST = "Historical financial state not independently verified.";

/** The chain's own records for the fixture programme, at a block. */
function stateOf(over: { escrow?: Partial<ProgramView["escrow"]>; tiers?: [number, number]; activated?: number; drop?: number[]; block?: bigint } = {}): ChainState {
  const v = view();
  const essential = new Map<bigint, any>();
  for (const t of v.timelines) for (const m of t.marks) essential.set(m.invoiceId, { id: m.invoiceId, merchant: t.address, amount: m.amount, paid: true, payer: m.payer, paidAt: BigInt(m.at), createdAt: 0n, refHash: `0x${"00".repeat(32)}`, paidTx: undefined });
  const merchants = v.merchants.map((m, i) => (over.drop?.includes(i) ? { ...m, activated: false, activatedAt: 0n, activationInvoiceId: 0n } : m));
  return {
    id: 1n, program: { ...v.program, activatedCount: over.activated ?? merchants.filter((m) => m.activated).length }, roster: v.roster, merchants, essential,
    escrow: { ...v.escrow, ...over.escrow }, tiers: over.tiers ?? (v.tiers as [number, number]), chainNow: S + 9 * DAY, chainBlock: over.block ?? SNAP, fetchedAt: 0,
    snapshot: { chainId: 1990, number: over.block ?? SNAP, hash: `0x${"ab".repeat(32)}`, timestamp: S + 9 * DAY, retrievedAt: 0, hashRechecked: true },
  } as unknown as ChainState;
}

const iPaid = (merchant: `0x${string}`, invoiceId: bigint, payer: `0x${string}`, amount: bigint) => ({
  address: CONTRACT, data: encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [payer, amount]),
  topics: encodeEventTopics({ abi: footfallAbi, eventName: "InvoicePaid", args: { programId: 1n, invoiceId, merchant } }) as `0x${string}`[],
});
/** Receipts for every transaction the fixture report cites, as the chain would hold them. */
function receipts(v = view()): Record<string, { status: "success" | "reverted"; blockNumber: bigint; logs: { address: string; topics: readonly `0x${string}`[]; data: `0x${string}` }[] }> {
  const out: Record<string, any> = {};
  for (const t of v.timelines) for (const m of t.marks) out[m.tx as string] = { status: "success", blockNumber: 2n, logs: [iPaid(t.address, m.invoiceId, m.payer, m.amount)] };
  out[tx(901)] = { status: "success", blockNumber: 9n, logs: [{ address: CONTRACT, data: encodeAbiParameters([{ type: "uint256" }], [U(5)]), topics: encodeEventTopics({ abi: footfallAbi, eventName: "Claimed", args: { programId: 1n, tier: 1, beneficiary: BUILDER } }) }] };
  out[tx(900)] = { status: "success", blockNumber: 1n, logs: [{ address: CONTRACT, data: encodeAbiParameters([{ type: "bytes32" }], [HASH]), topics: encodeEventTopics({ abi: footfallAbi, eventName: "ProgramCreated", args: { programId: 1n } }) }] };
  return out;
}
function chainOf(o: { latest?: ChainState; hist?: ChainState | "fail"; rc?: Record<string, any>; rcFail?: boolean } = {}): EvidenceChain & { asked: (bigint | undefined)[]; receiptsAsked: string[] } {
  const asked: (bigint | undefined)[] = [], receiptsAsked: string[] = [];
  const rc = o.rc ?? receipts();
  return {
    contract: CONTRACT, asked, receiptsAsked,
    async stateAt(_id, block) { asked.push(block); if (block === undefined) return o.latest ?? stateOf(); if (o.hist === "fail") throw new Error("missing trie node"); return o.hist ?? stateOf(); },
    async receipt(hash) { receiptsAsked.push(hash); if (o.rcFail) throw new Error("rpc down"); return rc[hash]; },
  };
}
const file = () => JSON.parse(reportJson(buildReport(view(), ctx())));
const by = (cs: FileCheck[], id: string) => cs.find((c) => c.id === id)!;
const own = (r: any) => verifyReportFile(JSON.stringify(r));

describe("web/lib/report: checking an export against the chain, by category", () => {
  it("a genuine export, compared with the chain it describes, is verified in B, D and E and says exactly that", async () => {
    const cs = await checkAgainstChain(file(), chainOf());
    expect(cs.map((c) => [c.id, c.outcome])).to.deep.equal([["chain", "verified"], ["financial-state", "verified"], ["activation-records", "verified"], ["transactions", "verified"]]);
    const v = verdictOf([...own(file()).checks, ...cs]);
    expect(v.tone).to.equal("scoped");
    expect(v.text).to.equal("Immutable programme terms and roster agree with the blockchain. Financial arithmetic has been checked for internal consistency. Other evidence is independently verified only where explicitly indicated.");
    expect(v.text).to.not.match(/every check passed|agrees with the chain\./i);
  });

  it("never claims more than it did: the file alone is 'internally consistent', never 'verified'", () => {
    const v = verifyReportFile(reportJson(buildReport(view(), ctx())));
    expect(v.checks.map((c) => c.outcome).every((o) => o === "consistent")).to.equal(true);
    expect(verdictOf(v.checks).text).to.match(/does not yet show it describes the programme on chain/);
    expect(OUTCOME_LABEL).to.deep.include({ verified: "Verified", consistent: "Internally consistent", mismatch: "Mismatch", "not-checked": "Not checked", unavailable: "Unavailable", incomplete: "Incomplete" });
  });

  it("an altered activation record (payer, amount, time, invoice) is a mismatch against the contract even though the hash and arithmetic hold", async () => {
    for (const edit of [(r: any) => { r.activations[0].firstPayer = w(0x99); }, (r: any) => { r.activations[0].activatingAmount = "999999"; }, (r: any) => { r.activations[0].firstPaidAt += 1; r.activations[0].actualIntervalSeconds -= 1; }, (r: any) => { r.activations[0].firstInvoiceId = "77"; }]) {
      const r = file(); edit(r);
      expect(by(own(r).checks, "hash").outcome, "the hash still recomputes").to.equal("consistent");
      expect(by(own(r).checks, "money").outcome).to.equal("consistent");
      const cs = await checkAgainstChain(r, chainOf());
      expect(by(cs, "chain").outcome).to.equal("verified");
      expect(by(cs, "activation-records").outcome).to.equal("mismatch");
      expect(verdictOf(cs).tone).to.equal("bad");
    }
  });

  it("a fabricated transaction reference is a mismatch; one that is real but is the wrong event, the wrong payer, or reverted is too", async () => {
    const r = file();
    r.activations[0].firstTx = { hash: tx(0xdead), url: "x" };
    expect(by(await checkAgainstChain(r, chainOf()), "transactions")).to.deep.include({ outcome: "mismatch" });
    expect(by(await checkAgainstChain(r, chainOf()), "transactions").detail).to.match(/no such transaction/);

    const g = file(), rc = receipts();
    rc[g.activations[0].firstTx.hash].logs = [iPaid(M[0], 1n, w(0x66), U(0.5))]; // someone else paid
    expect(by(await checkAgainstChain(g, chainOf({ rc })), "transactions").outcome).to.equal("mismatch");
    const rc2 = receipts(); rc2[g.activations[0].firstTx.hash].status = "reverted";
    expect(by(await checkAgainstChain(g, chainOf({ rc: rc2 })), "transactions").detail).to.match(/reverted/);
    const rc3 = receipts(); rc3[g.activations[0].firstTx.hash].logs[0].address = w(0xbad);
    expect(by(await checkAgainstChain(g, chainOf({ rc: rc3 })), "transactions").detail).to.match(/no matching InvoicePaid from this contract/);
  });

  it("a wrong claim or refund amount, or one attributed to the wrong tier, is a mismatch against its receipt", async () => {
    const r = file(); r.state.claimedTx[0].amount = "6000000";
    expect(by(await checkAgainstChain(r, chainOf()), "transactions").detail).to.match(/claim of tier 1/);
    const q = file(); q.state.claimedTx[0].tier = 2;
    expect(by(await checkAgainstChain(q, chainOf()), "transactions").outcome).to.equal("mismatch");
  });

  it("arithmetic that is internally consistent but false is caught by the chain, not by the file", async () => {
    // claim recorded as not yet made: earned 5 unclaimed, claimed 0. Adds up, tiers explain it, but the contract says it was claimed.
    const r = file();
    r.state.money.earnedUnclaimed = "5000000"; r.state.money.claimed = "0"; r.state.money.remaining = "25000000";
    r.state.tiers[0].state = "earned";
    const v = own(r);
    expect(by(v.checks, "money").outcome).to.equal("consistent");
    expect(by(v.checks, "money-tiers").outcome).to.equal("consistent");
    expect(v.ok).to.equal(true);
    const cs = await checkAgainstChain(r, chainOf());
    expect(by(cs, "financial-state").outcome).to.equal("mismatch");
    expect(by(cs, "financial-state").detail).to.match(/claimed: file 0, chain 5000000/);
  });

  it("impossible and inconsistent figures are refused by the arithmetic, each by name", () => {
    const cases: [(r: any) => void, RegExp][] = [
      [(r) => { r.state.money.remaining = "1"; }, /remaining 1 is not earned \+ locked/],
      [(r) => { r.state.money.deposited = "30000000"; }, /deposited 30000000 is not the two rewards/],
      [(r) => { r.state.money.claimed = "26000000"; r.state.money.locked = "0"; r.state.money.remaining = "0"; }, /more has left escrow than was deposited|not 25000000/],
      [(r) => { r.state.money.locked = "0"; }, /earned \+ locked \+ claimed \+ refunded/],
    ];
    for (const [edit, re] of cases) { const r = file(); edit(r); const c = by(own(r).checks, "money"); expect(c.outcome).to.equal("mismatch"); expect(c.detail).to.match(re); }
    const r = file(); r.state.tiers[0].state = "refunded"; // money says claimed
    expect(by(own(r).checks, "money-tiers").outcome).to.equal("mismatch");
  });

  it("derived counts that cannot follow from the records are caught without the chain", () => {
    const r = file(); r.state.activatedWallets = 5;
    expect(by(own(r).checks, "derived").outcome).to.equal("mismatch");
    const q = file(); q.activations[0].actualIntervalSeconds += 5;
    expect(by(own(q).checks, "activations-internal").outcome).to.equal("mismatch");
    const z = file(); z.activations[0].activatingAmount = "1"; // below the minimum
    expect(by(own(z).checks, "activations-internal").detail).to.match(/below the minimum/);
  });

  it("a refunded tier is an unearned one: a settled programme (tier 1 claimed, tier 2 refunded) is consistent with its activations", () => {
    const r = file();
    r.state.tiers = [{ tier: 1, state: "claimed" }, { tier: 2, state: "refunded" }];
    r.state.money = { ...r.state.money, earnedUnclaimed: "0", locked: "0", claimed: "5000000", refunded: "20000000", remaining: "0" };
    const c = own(r).checks;
    expect(by(c, "money-tiers").outcome).to.equal("consistent");
    expect(by(c, "derived").outcome).to.equal("consistent");
    r.state.tiers[1].state = "claimed"; // claimed although only two wallets activated: tier 2 needs four
    expect(by(own(r).checks, "derived").outcome).to.equal("mismatch");
  });

  it("when the node cannot answer for the snapshot block the file says so and is not compared with the present", async () => {
    const present = stateOf({ escrow: { claimed: U(25), remaining: 0n, locked: 0n } }); // the present differs, legitimately
    const c = chainOf({ hist: "fail", latest: present });
    const cs = await checkAgainstChain(file(), c);
    const d = by(cs, "financial-state");
    expect(d.outcome).to.equal("unavailable");
    expect(d.detail).to.include(HIST);
    expect(d.outcome).to.not.equal("mismatch");
    expect(by(cs, "chain").outcome).to.equal("verified");
    expect(verdictOf([...own(file()).checks, ...cs]).text).to.match(/Unavailable, Incomplete or Not checked/);
  });

  it("a legitimate historical report still verifies after the live state has moved on", async () => {
    const later = stateOf({ escrow: { claimed: U(25), remaining: 0n, locked: 0n }, tiers: [2, 3], block: SNAP + 5000n });
    const cs = await checkAgainstChain(file(), chainOf({ latest: later }));
    expect(by(cs, "chain").outcome).to.equal("verified");
    expect(by(cs, "financial-state").outcome).to.equal("verified");
  });

  it("the historical comparison reads the snapshot block named in the file, and the terms are read from the latest state", async () => {
    const c = chainOf();
    await checkAgainstChain(file(), c);
    expect(c.asked).to.deep.equal([undefined, SNAP]);
  });

  it("a wallet listed as activated that was not yet activated at the snapshot, and one that is left out, are mismatches", async () => {
    const early = stateOf({ drop: [1], activated: 1 });
    const a = await checkAgainstChain(file(), chainOf({ hist: early }));
    expect(by(a, "activation-records").detail).to.match(/is not activated at block/);
    const r = file(); r.activations.pop(); r.state.activatedWallets = 1;
    const b = await checkAgainstChain(r, chainOf());
    expect(by(b, "activation-records").detail).to.match(/missing from the file/);
  });

  it("a different programme is not compared further: B is a mismatch and the rest is not checked", async () => {
    const r = file(); r.programme.terms.minAmount = "1";
    const cs = await checkAgainstChain(r, chainOf());
    expect(by(cs, "chain").outcome).to.equal("mismatch");
    expect(cs.slice(1).every((c) => c.outcome === "not-checked")).to.equal(true);
  });

  it("an unreadable chain leaves everything on-chain unavailable and the verdict says it is internally consistent only", async () => {
    const c: EvidenceChain = { contract: CONTRACT, stateAt: async () => { throw new Error("down"); }, receipt: async () => { throw new Error("down"); } };
    const cs = await checkAgainstChain(file(), c);
    expect(cs.every((x) => x.outcome === "unavailable")).to.equal(true);
    expect(verdictOf([...own(file()).checks, ...cs]).text).to.match(/internally consistent only/);
  });

  it("receipts are read in bounded number: more references than the limit are reported incomplete, not verified", async () => {
    const r = file(), rc = receipts();
    r.state.claimedTx = Array.from({ length: MAX_RECEIPT_CHECKS + 5 }, (_, i) => ({ tier: 1, amount: U(5).toString(), hash: tx(5000 + i), url: "x" }));
    for (let i = 0; i < MAX_RECEIPT_CHECKS + 5; i++) rc[tx(5000 + i)] = rc[tx(901)];
    const c = chainOf({ rc });
    const t = by(await checkAgainstChain(r, c), "transactions");
    expect(t.outcome).to.equal("incomplete");
    expect(c.receiptsAsked.length).to.be.at.most(MAX_RECEIPT_CHECKS);
    expect(t.detail).to.match(/not checked|not independently checked/);
  });

  it("receipts that cannot be read are 'unavailable', not passed", async () => {
    expect(by(await checkAgainstChain(file(), chainOf({ rcFail: true })), "transactions").outcome).to.equal("unavailable");
  });

  it("the report names its snapshot: chain, block, hash, block time, retrieval time and whether the hash was re-read", () => {
    const v = view();
    (v as any).snapshot = { chainId: 1990, number: SNAP, hash: `0x${"cd".repeat(32)}`, timestamp: S + 9 * DAY, retrievedAt: 1_800_000_000_500, hashRechecked: true };
    const s = buildReport(v, ctx()).snapshot;
    expect(s).to.deep.include({ chainId: 1990, blockNumber: "12345678", blockHash: `0x${"cd".repeat(32)}`, blockTimestampUnix: S + 9 * DAY, retrievedAtUnix: 1_800_000_000, blockHashRechecked: true });
    expect(s.scope).to.match(/not finality/);
  });
});
