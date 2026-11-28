import { expect } from "chai";
import { ROSTER_MAX, ROSTER_MIN, ENTRY_CAP, CSV_MAX_CHARS, evaluateCohort, lineProblem, parseCsv, splitEntries } from "../web/lib/cohort";
import type { NameResolution } from "../web/lib/qieid";

// The cohort stage turns what a funder types into the exact address list the contract receives. These tests pin what is accepted, what is
// refused, and in which words, using the contract's own rules: 3 to 50 distinct, non-zero wallets, never the funder or the builder.

const a = (n: number) => `0x${n.toString(16).padStart(40, "0")}`; // all digits and lower-case letters: valid without a checksum
const FUNDER = "0x1111111111111111111111111111111111111111";
const BUILDER = "0x2222222222222222222222222222222222222222";
const ts = { checkedAt: 1, ms: 5 };
const resolved = (name: string, address: string): NameResolution => ({ status: "resolved", name, address, reverse: { kind: "same" }, ...ts });

describe("web/lib/cohort: evaluating a cohort", () => {
  it("accepts three to fifty distinct wallets and returns them in the order entered", () => {
    const e = evaluateCohort([a(10), a(11), a(12)]);
    expect(e.complete).to.equal(true);
    expect(e.size).to.equal("ok");
    expect(e.roster.map((x) => x.toLowerCase())).to.deep.equal([a(10), a(11), a(12)]);
    expect(evaluateCohort(Array.from({ length: ROSTER_MAX }, (_, i) => a(100 + i))).complete).to.equal(true);
  });

  it("returns checksummed addresses", () => {
    const e = evaluateCohort(["0xfb6916095ca1df60bb79ce92ce3ea74c37c5d359", a(2), a(3)]);
    expect(e.roster[0]).to.equal("0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359");
  });

  it("counts the contract's size limits as constants it enforces", () => {
    expect(ROSTER_MIN).to.equal(3);
    expect(ROSTER_MAX).to.equal(50);
    expect(evaluateCohort([a(1), a(2)]).size).to.equal("few");
    expect(evaluateCohort(Array.from({ length: ROSTER_MAX + 1 }, (_, i) => a(100 + i))).size).to.equal("many");
    expect(evaluateCohort([]).size).to.equal("few");
  });

  it("gives no roster while anything is wrong or still being looked up", () => {
    expect(evaluateCohort([a(1), a(2), a(3), "junk"]).roster).to.deep.equal([]);
    expect(evaluateCohort([a(1), a(2), "late.qie"]).roster).to.deep.equal([]);
    expect(evaluateCohort([a(1), a(2)]).roster).to.deep.equal([]);
  });

  it("rejects text that is not an address", () => {
    for (const bad of ["hello", "0x123", `0x${"g".repeat(40)}`, a(1).slice(0, 41), `${a(1)}00`, "=HYPERLINK(\"http://evil\")", "@SUM(1+1)", "<script>alert(1)</script>"]) {
      const l = evaluateCohort([bad]).lines[0].status;
      expect(l.kind, bad).to.equal("invalid");
    }
  });

  it("rejects the zero address however it is written", () => {
    for (const zero of ["0x0000000000000000000000000000000000000000", "0x0000000000000000000000000000000000000000".toUpperCase().replace("0X", "0x")]) {
      const s = evaluateCohort([zero]).lines[0].status;
      expect(s).to.deep.equal({ kind: "invalid", why: "zero" });
    }
  });

  it("rejects a mixed-case address whose checksum is wrong, because it may be mistyped", () => {
    const good = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
    const bad = "0xfb6916095ca1df60bB79Ce92cE3Ea74c37c5d359"; // one letter's case changed
    expect(evaluateCohort([good]).lines[0].status.kind).to.equal("ok");
    expect(evaluateCohort([bad]).lines[0].status).to.deep.equal({ kind: "invalid", why: "checksum" });
  });

  it("excludes the funder and the builder, whatever the letter case", () => {
    const e = evaluateCohort([FUNDER.toUpperCase().replace("0X", "0x"), BUILDER, a(3)], { funder: FUNDER, builder: BUILDER });
    expect(e.lines[0].status).to.deep.include({ kind: "excluded", role: "funder" });
    expect(e.lines[1].status).to.deep.include({ kind: "excluded", role: "builder" });
    expect(lineProblem(e.lines[0].status)).to.match(/funder/);
    expect(lineProblem(e.lines[1].status)).to.match(/builder/);
  });

  it("names the first line a duplicate repeats, whatever the letter case", () => {
    const e = evaluateCohort([a(10), a(11), a(10).toUpperCase().replace("0X", "0x"), a(10)]);
    expect(e.lines[2].status).to.deep.include({ kind: "duplicate", of: 1 });
    expect(e.lines[3].status).to.deep.include({ kind: "duplicate", of: 1 });
    expect(e.ok).to.equal(2);
    expect(e.problems).to.equal(2);
  });

  it("treats a QIE ID that points at an address already listed as a duplicate", () => {
    const res = new Map([["shop.qie", resolved("shop.qie", a(10))]]);
    const e = evaluateCohort([a(10), "shop.qie", a(12)], { resolutions: res });
    expect(e.lines[1].status).to.deep.include({ kind: "duplicate", of: 1 });
  });

  it("resolves QIE IDs through the answers it is given and waits for the ones it lacks", () => {
    const res = new Map([["shop.qie", resolved("shop.qie", a(20))]]);
    const e = evaluateCohort(["Shop.QIE", "later.qie", a(30)], { resolutions: res });
    expect(e.lines[0].status).to.deep.include({ kind: "ok", name: "shop.qie" });
    expect(e.lines[1].status).to.deep.equal({ kind: "pending", name: "later.qie" });
    expect(e.pending).to.equal(1);
    expect(e.complete).to.equal(false);
  });

  it("reports a QIE ID with no record, or one that could not be checked, as different things", () => {
    const res = new Map<string, NameResolution>([
      ["nobody.qie", { status: "unregistered", name: "nobody.qie", reason: "No record.", ...ts }],
      ["down.qie", { status: "unavailable", name: "down.qie", reason: "Service down.", ...ts }],
    ]);
    const e = evaluateCohort(["nobody.qie", "down.qie"], { resolutions: res });
    expect(e.lines[0].status.kind).to.equal("unregistered");
    expect(e.lines[1].status.kind).to.equal("unavailable");
    expect(lineProblem(e.lines[0].status)).to.match(/no wallet address on record/);
    expect(lineProblem(e.lines[1].status)).to.match(/could not be looked up/);
  });

  it("rejects a malformed QIE ID without asking anyone", () => {
    for (const bad of ["a b.qie", "UPPER_case.qie", "-x.qie", "x..qie", ".qie", "тест.qie"]) {
      const s = evaluateCohort([bad]).lines[0].status;
      expect(s.kind, bad).to.equal("invalid");
    }
  });

  it("never lets a funder's resolved name point the cohort at the funder", () => {
    const res = new Map([["me.qie", resolved("me.qie", FUNDER)]]);
    const e = evaluateCohort(["me.qie"], { funder: FUNDER, resolutions: res });
    expect(e.lines[0].status).to.deep.include({ kind: "excluded", role: "funder" });
  });

  it("is quiet about fine and pending lines and wordy only about problems", () => {
    expect(lineProblem({ kind: "ok", address: a(1) as `0x${string}` })).to.equal("");
    expect(lineProblem({ kind: "pending", name: "x.qie" })).to.equal("");
    for (const why of ["format", "checksum", "zero", "name"] as const) expect(lineProblem({ kind: "invalid", why })).to.not.equal("");
  });
});

describe("web/lib/cohort: reading typed and pasted entries", () => {
  it("splits on lines, spaces, commas and semicolons and drops empties", () => {
    expect(splitEntries(`${a(1)}\n${a(2)}, ${a(3)};${a(4)}\r\n\r\n  ${a(5)}  `).entries).to.deep.equal([a(1), a(2), a(3), a(4), a(5)]);
  });

  it("strips quotes and brackets around an entry and a leading byte-order mark", () => {
    expect(splitEntries(`﻿"${a(1)}" '${a(2)}' <${a(3)}> (shop.qie)`).entries).to.deep.equal([a(1), a(2), a(3), "shop.qie"]);
  });

  it("keeps at most the entry cap and says so", () => {
    const text = Array.from({ length: ENTRY_CAP + 25 }, (_, i) => a(i + 1)).join("\n");
    const r = splitEntries(text);
    expect(r.entries.length).to.equal(ENTRY_CAP);
    expect(r.truncated).to.equal(true);
    expect(splitEntries(a(1)).truncated).to.equal(false);
  });
});

describe("web/lib/cohort: importing a CSV file safely", () => {
  it("reads a plain one-column list", () => {
    const r = parseCsv(`${a(1)}\n${a(2)}\n${a(3)}\n`);
    expect(r.entries).to.deep.equal([a(1), a(2), a(3)]);
    expect(r.header).to.equal(false);
  });

  it("uses the wallet column of a file with a header", () => {
    const r = parseCsv(`name,wallet,city\n"Cafe, The",${a(1)},Lagos\nKiosk,${a(2)},Accra\n`);
    expect(r.header).to.equal(true);
    expect(r.column).to.equal("wallet");
    expect(r.entries).to.deep.equal([a(1), a(2)]);
  });

  it("finds the wallet column of a headerless file", () => {
    const r = parseCsv(`Cafe,${a(1)}\nKiosk,${a(2)}\n`);
    expect(r.entries).to.deep.equal([a(1), a(2)]);
  });

  it("accepts semicolons, tabs and Windows line endings", () => {
    expect(parseCsv(`address;note\r\n${a(1)};a\r\n${a(2)};b\r\n`).entries).to.deep.equal([a(1), a(2)]);
    expect(parseCsv(`address\tnote\n${a(1)}\tx\n`).entries).to.deep.equal([a(1)]);
  });

  it("keeps formula-looking cells as plain text for the validator to reject", () => {
    const r = parseCsv(`address\n=HYPERLINK("http://evil","x")\n@SUM(A1)\n+1+1\n-2+3\n${a(1)}\n`);
    expect(r.entries.length).to.equal(5);
    const e = evaluateCohort(r.entries);
    expect(e.lines.filter((l) => l.status.kind === "invalid").length).to.equal(4);
    expect(e.ok).to.equal(1);
  });

  it("refuses a file that is far too large", () => {
    const r = parseCsv(a(1) + "\n" + "x".repeat(CSV_MAX_CHARS));
    expect(r.entries).to.deep.equal([]);
    expect(r.problem).to.match(/larger than 100 KB/);
  });

  it("says when a file is empty, and caps the number of rows it keeps", () => {
    expect(parseCsv("").problem).to.match(/empty/);
    expect(parseCsv("\n\n").problem).to.match(/empty/);
    const many = parseCsv(Array.from({ length: ENTRY_CAP + 10 }, (_, i) => a(i + 1)).join("\n"));
    expect(many.entries.length).to.equal(ENTRY_CAP);
    expect(many.truncated).to.equal(true);
  });
});
