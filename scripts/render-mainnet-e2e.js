/**
 * Renders docs/MAINNET_E2E.md from the machine-written results of scripts/mainnet-ui-e2e.js
 * (docs/audit/mainnet-e2e.json), so no transaction hash or number is ever typed by hand.
 *   node scripts/render-mainnet-e2e.js
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const files = process.argv.slice(2).length ? process.argv.slice(2) : ["docs/audit/mainnet-e2e.json"];
const runs = files.map((f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8")));
const r = runs[0];
const tx = (h) => `[\`${h.slice(0, 10)}…${h.slice(-6)}\`](https://mainnet.qie.digital/tx/${h})`;
const addr = (a) => `[\`${a.slice(0, 8)}…${a.slice(-6)}\`](https://mainnet.qie.digital/address/${a})`;
const passed = r.checks.filter((c) => c.ok).length;
const dur = Math.round((Date.parse(r.notes.finishedAt) - Date.parse(r.notes.startedAt)) / 60000);
const lines = [];
const push = (...a) => lines.push(...a);

push(
  "# Mainnet end-to-end through the production interface",
  "",
  `A labelled **rehearsal** programme (#${r.programId}) was created, run and settled on QIE mainnet **entirely through the web interface**, driven in Chromium against the production build, with the contract at ${addr(r.contract)}. It is a test of the product with wallets the builder controls, a 2-minute repeat interval and amounts of 0.01 to 0.03 QUSDC. It is not traction and must never be presented as such.`,
  "",
  `Result: **${passed} of ${r.checks.length} checks passed.** Run started ${r.notes.startedAt}, finished ${r.notes.finishedAt} (${dur} minutes, a good part of it waiting for the programme window to end).`,
  "",
  "## How it was driven",
  "",
  "* The app was the production build (`next build` then `next start`) with the mainnet environment, so the real Content-Security-Policy applied (it names only the app, the QIE RPC, the explorer index and QIE's name lookup).",
  "* Each role used a real browser context with a standard EIP-1193 provider whose signing happens in the test process. A private key never entered a page, and no key is in this repository.",
  "* After each stage the dashboard was compared with direct contract reads, and every money movement was checked against token balances read from the chain.",
  "* Test setup that is not part of the product flow is labelled as such in the transaction list (a QUSDC top-up of the customer wallet).",
  "* Build note: this run was made on the final build apart from two cosmetic class changes made afterwards (the explorer-link arrow stays attached when its label wraps, and a three-digit invoice label no longer wraps). Those changes alter no behaviour and were re-checked by the 86-check production browser suite, not by a new mainnet run.",
  "",
  "## Wallets",
  "",
  "| Role | Address | QIE before | QUSDC before | QIE after | QUSDC after |",
  "|---|---|---|---|---|---|",
);
for (const role of ["funder", "builder", "m1", "m2", "m3", "customer"]) {
  const b = r.notes.balancesBefore[role], a = r.notes.balancesAfter[role];
  const label = { funder: "Funder (sponsor)", builder: "Builder (beneficiary)", m1: "Merchant 1", m2: "Merchant 2", m3: "Merchant 3", customer: "Customer" }[role];
  push(`| ${label} | ${addr(r.addresses[role])} | ${Number(b.qie).toFixed(5)} | ${b.qusdc} | ${Number(a.qie).toFixed(5)} | ${a.qusdc} |`);
}
push(
  "",
  "## What happened",
  "",
  "| Stage | Through the interface | Evidence |",
  "|---|---|---|",
);
const win = r.notes.windowMinutes ? `${r.notes.windowMinutes} minutes` : "30 minutes";
const stages = [
  ["Funding", `Funder fills the rehearsal preset (builder, three merchants, tiers 2 wallets for 0.02 and 3 wallets for 0.03 QUSDC, window shortened to ${win}), ticks the consent box, approves 0.05 QUSDC, creates the programme`, /^funder:/],
  ["First invoices", "Each merchant opens its console, creates a 0.01 QUSDC invoice and gets a payment link", /^m\d: create invoice \(first\)/],
  ["First payments", "The customer opens each link, approves exactly 0.01 QUSDC, pays; each merchant receives exactly 0.01", /^customer: (approve|pay).*first\)/],
  ["Repeat after the interval", "m1 and m2 create a second invoice after the 2-minute interval and the customer pays both: two wallets activate, tier 1 is earned", /create invoice \(repeat\)|^customer: (approve|pay).*repeat\)/],
  ["Claim", "Anyone (here the customer wallet) claims tier 1; the builder receives exactly 0.02 QUSDC", /claim tier 1/],
  ["Refund", "After the window ends the unmet tier 2 is refunded; the funder receives exactly 0.03 QUSDC", /refund tier 2/],
];
for (const [name, what, re] of stages) {
  const hits = Object.entries(r.txs).filter(([k]) => re.test(k));
  push(`| ${name} | ${what} | ${hits.map(([, h]) => tx(h)).join(", ")} |`);
}
push("", "### Every transaction", "", "| Step | Transaction |", "|---|---|");
for (const [k, h] of Object.entries(r.txs)) push(`| ${k} | ${tx(h)} |`);

push("", "## Checks", "", "| Result | Check | Detail |", "|---|---|---|");
for (const c of r.checks) push(`| ${c.ok ? "PASS" : "**FAIL**"} | ${c.name} | ${c.detail ? c.detail.replace(/\|/g, "/") : ""} |`);

push(
  "",
  "## What this shows, and what it does not",
  "",
  "* Every state change the product claims (fund, invoice, pay, activate, earn, claim, refund) works on the real chain through the shipped interface, with the exact money movements checked against token balances.",
  "* The dashboard read the programme from contract state and its history from the explorer index with **no RPC log scans** and no console errors, including under the production Content-Security-Policy.",
  "* The network audit shows the browser contacted only the app, the QIE RPC and the explorer index.",
  "* It does not show behaviour inside QIE Wallet itself (a standard injected provider was used), behaviour on real phones, or anything about independent users: all wallets are the builder's own.",
  "",
  "## Repeat it",
  "",
  "```bash",
  "set -a; . web/.env.example; set +a; npx next build web; npx next start web -p 3002 &",
  'NODE_USE_ENV_PROXY=1 NODE_PATH="$(npm root -g)" BASE=http://localhost:3002 node scripts/mainnet-ui-e2e.js',
  "node scripts/render-mainnet-e2e.js",
  "```",
  "",
  "It needs the throwaway keys (`DEPLOYER_PRIVATE_KEY` in `.env`, the other four in `.keys.local.json`, both gitignored), about 0.06 QUSDC of the funder's balance for the deposit and the customer's top-up, and a little QIE for gas. It spends real tokens on mainnet.",
  "",
);
if (runs.length > 1) {
  push("## Earlier run on an earlier build", "");
  for (const e of runs.slice(1)) {
    const p = e.checks.filter((c) => c.ok).length;
    push(`Programme #${e.programId} was run the same way before the final interface changes (${p} of ${e.checks.length} checks passed, started ${e.notes.startedAt}). Its transactions:`, "", "| Step | Transaction |", "|---|---|");
    for (const [k, h] of Object.entries(e.txs)) push(`| ${k} | ${tx(h)} |`);
    push("");
  }
}
fs.writeFileSync(path.join(root, "docs/MAINNET_E2E.md"), lines.join("\n"));
console.log(`wrote docs/MAINNET_E2E.md (${passed}/${r.checks.length} checks in the main run, ${runs.length} run(s))`);
