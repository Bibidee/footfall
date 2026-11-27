#!/usr/bin/env node
/**
 * Mutation check for contracts/Footfall.sol.
 *
 * Applies one deliberate bug at a time to a throw-away copy of the project, then runs the hand-written unit
 * suite and the differential fuzz suite against it. A mutant is KILLED when a suite fails. A suite that stays
 * green against a bug cannot be trusted to catch that bug, so every survivor is listed and explained.
 *
 *   node scripts/mutation-check.mjs                 # all mutants, 3 in parallel
 *   node scripts/mutation-check.mjs M01 M09         # selected mutants
 *   JOBS=2 node scripts/mutation-check.mjs
 *
 * Writes docs/audit/mutation-report.md and docs/audit/mutation-report.json. The real contract is never modified:
 * mutants live in a copy under the OS temp directory (node_modules is linked, .env is not copied).
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "contracts/Footfall.sol";
const JOBS = Number(process.env.JOBS ?? 3);

/** id, what the bug is, the exact text it replaces (must occur once) and its replacement. */
const MUTANTS = [
  { id: "M01", what: "activation needs strictly more than the interval (`<=` instead of `<`)",
    from: "block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap", to: "block.timestamp <= uint256(m.firstPaidAt) + p.terms.minGap" },
  { id: "M02", what: "activation allowed one second before the interval has passed",
    from: "block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap", to: "block.timestamp + 1 < uint256(m.firstPaidAt) + p.terms.minGap" },
  { id: "M03", what: "the interval restarts at every payment that does not activate (measured from the latest payment, not the first)",
    from: "if (m.activated || block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap) return;",
    to: "if (m.activated) return;\n        if (block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap) { m.firstPaidAt = uint64(block.timestamp); return; }" },
  { id: "M04", what: "a merchant can be activated more than once (the `activated` guard is dropped)",
    from: "if (m.activated || block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap) return;",
    to: "if (block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap) return;" },
  { id: "M05", what: "any enrolled wallet may pay another merchant's invoice",
    from: "\n                || _merchants[programId][payer].enrolled\n", to: "\n" },
  { id: "M06", what: "a merchant may pay its own invoice (explicit check removed)",
    equivalent: "Equivalent mutant: `payer == inv.merchant` is subsumed by the enrolled-wallet check. An invoice's merchant is always enrolled and enrolment never changes, so no input behaves differently. The explicit check is kept as defence in depth.",
    from: "payer == inv.merchant || payer == p.terms.funder", to: "payer == p.terms.funder" },
  { id: "M07", what: "the funder may pay an invoice",
    from: "payer == p.terms.funder || payer == p.terms.beneficiary", to: "payer == p.terms.beneficiary" },
  { id: "M08", what: "the builder (beneficiary) may pay an invoice",
    from: "payer == p.terms.funder || payer == p.terms.beneficiary", to: "payer == p.terms.funder" },
  { id: "M09", what: "claim does not reduce the open liabilities",
    from: "totalClaimed[programId] += amount;\n        totalOpenLiabilities -= amount;", to: "totalClaimed[programId] += amount;" },
  { id: "M10", what: "refund does not reduce the open liabilities",
    from: "totalRefunded[programId] += amount;\n        totalOpenLiabilities -= amount;", to: "totalRefunded[programId] += amount;" },
  { id: "M11", what: "refund allowed one second before the programme ends",
    from: "if (block.timestamp < p.terms.end) revert ProgramNotEnded();", to: "if (block.timestamp + 1 < p.terms.end) revert ProgramNotEnded();" },
  { id: "M12", what: "refund refused at exactly the programme end (`<=`)",
    from: "if (block.timestamp < p.terms.end) revert ProgramNotEnded();", to: "if (block.timestamp <= p.terms.end) revert ProgramNotEnded();" },
  { id: "M13", what: "the window is inclusive at its end (payments and invoices accepted at exactly `end`)",
    from: "block.timestamp >= p.terms.start && block.timestamp < p.terms.end", to: "block.timestamp >= p.terms.start && block.timestamp <= p.terms.end" },
  { id: "M14", what: "the window excludes its first second",
    from: "block.timestamp >= p.terms.start && block.timestamp < p.terms.end", to: "block.timestamp > p.terms.start && block.timestamp < p.terms.end" },
  { id: "M15", what: "tier 1 needs one more activated wallet than its threshold",
    from: "count >= p.terms.threshold1", to: "count > p.terms.threshold1" },
  { id: "M16", what: "tier 2 is earned at tier 1's threshold",
    from: "count >= p.terms.threshold2", to: "count >= p.terms.threshold1" },
  { id: "M17", what: "claim does not mark the tier CLAIMED (a tier can be claimed repeatedly)",
    from: "        _setTier(p, tier, TierState.CLAIMED);\n", to: "" },
  { id: "M18", what: "refund also pays an EARNED tier",
    from: "if (state != TierState.UNMET) revert TierNotUnmet();", to: "if (state != TierState.UNMET && state != TierState.EARNED) revert TierNotUnmet();" },
  { id: "M19", what: "claim pays the caller instead of the beneficiary",
    from: "TOKEN.safeTransfer(p.terms.beneficiary, amount);", to: "TOKEN.safeTransfer(msg.sender, amount);" },
  { id: "M20", what: "refund pays the caller instead of the funder",
    from: "TOKEN.safeTransfer(p.terms.funder, amount);", to: "TOKEN.safeTransfer(msg.sender, amount);" },
  { id: "M21", what: "the minimum invoice amount is not enforced",
    from: "        if (amount < p.terms.minAmount) revert AmountBelowMinimum();\n", to: "" },
  { id: "M22", what: "the minimum invoice amount is exclusive (`<=`)",
    from: "if (amount < p.terms.minAmount) revert AmountBelowMinimum();", to: "if (amount <= p.terms.minAmount) revert AmountBelowMinimum();" },
  { id: "M23", what: "invoices can be created outside the window",
    from: "if (!_merchants[programId][msg.sender].enrolled) revert WalletNotEnrolled();\n        if (!_isActive(p)) revert ProgramNotActive();",
    to: "if (!_merchants[programId][msg.sender].enrolled) revert WalletNotEnrolled();" },
  { id: "M24", what: "payments are accepted outside the window",
    from: "Program storage p = _requireProgram(programId);\n        if (!_isActive(p)) revert ProgramNotActive();\n\n        Invoice storage inv",
    to: "Program storage p = _requireProgram(programId);\n\n        Invoice storage inv" },
  { id: "M25", what: "an invoice can be paid more than once",
    from: "        if (inv.paid) revert InvoiceAlreadyPaid();\n", to: "" },
  { id: "M26", what: "a wallet that is not enrolled can create invoices",
    from: "        if (!_merchants[programId][msg.sender].enrolled) revert WalletNotEnrolled();\n", to: "" },
  { id: "M27", what: "tier 2 pays tier 1's amount",
    from: "if (tier == 2) return (p.tier2, p.terms.amount2);", to: "if (tier == 2) return (p.tier2, p.terms.amount1);" },
  { id: "M28", what: "the open-liability counter is one unit short at funding",
    from: "totalOpenLiabilities += total;", to: "totalOpenLiabilities += total - 1;" },
  { id: "M29", what: "the activation payment is not recorded against the merchant (paidCount not incremented)",
    from: "        unchecked {\n            m.paidCount++;\n        }\n", to: "" },
  { id: "M30", what: "the programme's activated count is not capped by the roster (a second activation path counts again)",
    from: "count = ++p.activatedCount;", to: "count = p.activatedCount += 2;" },
];

function run(cmd, args, cwd, timeoutMs) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, HARDHAT_DISABLE_TELEMETRY_PROMPT: "true", FORCE_COLOR: "0" } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", (code) => { clearTimeout(timer); done({ code, out }); });
  });
}

/** The first failing assertion's message from mocha's failure summary (not the inline progress lines or the coverage printout). */
function firstFailure(out) {
  const summary = out.split(/\n\s+\d+ failing\n/)[1] ?? out;
  const block = summary.match(/\n\s+1\) ([^\n]*)\n([\s\S]{0,900}?)(?:\n\s+at |$)/);
  if (!block) return "failed";
  const lines = (block[1] + "\n" + block[2]).split("\n").map((l) => l.trim()).filter(Boolean);
  const err = lines.findIndex((l) => /Error|revert|expected/i.test(l));
  return (err >= 0 ? lines.slice(err).join(" ") : lines.join(" ")).replace(/\s+/g, " ").slice(0, 230);
}

async function runMutant(mutant, slot) {
  const dir = join(tmpdir(), "footfall-mutation", `slot${slot}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const f of ["contracts", "test", "hardhat.config.ts", "tsconfig.json", "package.json"]) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"), "dir");

  const file = join(dir, SOURCE);
  const original = readFileSync(file, "utf8");
  const count = original.split(mutant.from).length - 1;
  if (count !== 1) return { ...mutant, error: `pattern occurs ${count} times (must be exactly 1)` };
  writeFileSync(file, original.replace(mutant.from, () => mutant.to));

  const t0 = Date.now();
  const compile = await run("npx", ["hardhat", "compile"], dir, 300_000);
  if (compile.code !== 0) return { ...mutant, error: `does not compile: ${compile.out.split("\n").slice(-6).join(" ").slice(0, 300)}` };
  const unit = await run("npx", ["hardhat", "test", "test/Footfall.test.ts", "--no-compile", "--bail"], dir, 600_000);
  const fuzz = await run("npx", ["hardhat", "test", "test/Fuzz.test.ts", "--no-compile", "--bail"], dir, 900_000);
  const res = {
    ...mutant,
    unit: unit.code === 0 ? "survived" : "killed", unitBy: unit.code === 0 ? "" : firstFailure(unit.out),
    fuzz: fuzz.code === 0 ? "survived" : "killed", fuzzBy: fuzz.code === 0 ? "" : firstFailure(fuzz.out),
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  rmSync(dir, { recursive: true, force: true });
  return res;
}

const wanted = process.argv.slice(2);
const todo = MUTANTS.filter((m) => !wanted.length || wanted.includes(m.id));
const results = [];
let next = 0;
async function worker(slot) {
  while (next < todo.length) {
    const m = todo[next++];
    const r = await runMutant(m, slot);
    results.push(r);
    console.log(`${r.id} ${r.error ? "ERROR " + r.error : `unit ${r.unit}, fuzz ${r.fuzz}`}  (${r.what})`);
  }
}
await Promise.all(Array.from({ length: Math.min(JOBS, todo.length) }, (_, i) => worker(i)));
results.sort((a, b) => a.id.localeCompare(b.id));

if (!wanted.length) {
  const killedUnit = results.filter((r) => r.unit === "killed").length;
  const killedFuzz = results.filter((r) => r.fuzz === "killed").length;
  const either = results.filter((r) => r.unit === "killed" || r.fuzz === "killed").length;
  const real = results.filter((r) => !r.equivalent);
  const realKilled = real.filter((r) => r.unit === "killed" || r.fuzz === "killed").length;
  const lines = [
    "# Mutation check of contracts/Footfall.sol",
    "",
    "Generated by `node scripts/mutation-check.mjs`. One deliberate bug at a time was applied to a copy of the contract, then the unit suite (`test/Footfall.test.ts`) and the differential fuzz suite (`test/Fuzz.test.ts`) were run against it. KILLED means the suite failed (it noticed the bug).",
    "",
    `Mutants: ${results.length} (${real.length} behaviour-changing, ${results.length - real.length} equivalent). Killed by the unit suite: ${killedUnit}. Killed by the fuzz suite: ${killedFuzz}. Killed by at least one: ${either}. Behaviour-changing mutants killed by at least one suite: ${realKilled} of ${real.length}.`,
    "",
    `Equivalent mutants (a change that cannot alter behaviour) are excluded from the kill rate: ${results.filter((r) => r.equivalent).length}.`,
    "",
    "| Id | Bug | Unit suite | Fuzz suite | First failure seen by the fuzz suite |",
    "|---|---|---|---|---|",
    ...results.map((r) => `| ${r.id} | ${r.what} | ${r.error ? "error" : r.unit} | ${r.error ? r.error : r.fuzz} | ${(r.equivalent ? r.equivalent : r.fuzzBy || "").replace(/\|/g, "/")} |`),
    "",
  ];
  mkdirSync(join(ROOT, "docs/audit"), { recursive: true });
  writeFileSync(join(ROOT, "docs/audit/mutation-report.md"), lines.join("\n"));
  writeFileSync(join(ROOT, "docs/audit/mutation-report.json"), JSON.stringify(results, null, 2) + "\n");
  console.log(`\nkilled by unit ${killedUnit}/${results.length}, by fuzz ${killedFuzz}/${results.length}, by either ${either}/${results.length}; behaviour-changing killed ${realKilled}/${real.length}`);
}
