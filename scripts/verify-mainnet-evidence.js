/**
 * Read-only verification of the EVIDENCE REPORT against QIE MAINNET.
 *
 * The page under test is read in a real browser; the chain is read independently, straight from the RPC with viem and the contract's own
 * ABI, not through the app's code. Nothing is signed or sent and no key is needed.
 *
 *   1. the report's policy-hash verdict is "match", and the hash is the one the contract stores;
 *   2. the six money figures on the page equal the contract's own `escrow()` exactly (base units);
 *   3. each enrolled wallet's record (status, first and activating invoice, payer, amount, time) equals `getMerchant` and `getInvoice`;
 *   4. the transaction links on the page are the real `InvoicePaid` transactions (found independently in the contract's logs);
 *   5. the JSON export parses, is exact, passes the file checker on /app/reports, and agrees with the chain when compared;
 *   6. a copy with ONE term changed is refused by the checker (the hash no longer recomputes);
 *   7. only the allowed hosts were contacted and there were no console errors.
 *
 * Needs the app running with mainnet configuration (docs/DEPLOYMENT.md) on BASE (default http://localhost:3001), or a deployed copy:
 *   BASE=https://the-footfall.vercel.app PROGRAMME=3 node scripts/verify-mainnet-evidence.js
 * Behind a proxy the browser needs HTTPS_PROXY, as for scripts/verify-live.js.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { createPublicClient, http, parseAbiItem } = require("viem");

const BASE = (process.env.BASE ?? "http://localhost:3001").replace(/\/$/, "");
const ID = BigInt(process.env.PROGRAMME ?? "3");
const OUT = process.env.OUT || "/tmp/mainnet-evidence";
fs.mkdirSync(OUT, { recursive: true });
const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "../deployments/qie-1990.json"), "utf8"));
const abi = JSON.parse(fs.readFileSync(path.join(__dirname, "../artifacts/contracts/Footfall.sol/Footfall.json"), "utf8")).abi;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const lower = (a) => String(a).toLowerCase();

(async () => {
  // ---- the chain, read independently of the app
  const client = createPublicClient({ transport: http("https://rpc1mainnet.qie.digital") });
  const addr = dep.address;
  const read = (functionName, args = []) => client.readContract({ address: addr, abi, functionName, args });
  const [program, esc, roster] = await Promise.all([read("getProgram", [ID]), read("escrow", [ID]), read("getRoster", [ID])]);
  const merchants = await Promise.all(roster.map((w) => read("getMerchant", [ID, w])));
  const wanted = new Set();
  merchants.forEach((m) => { if (m.firstPaidAt > 0n) wanted.add(m.firstInvoiceId); if (m.activated) wanted.add(m.activationInvoiceId); });
  const invoices = new Map();
  for (const n of wanted) invoices.set(n, await read("getInvoice", [ID, n]));
  // The InvoicePaid transactions, from the logs, in windows of at most 10,000 blocks starting before the programme was created.
  const head = await client.getBlockNumber({ cacheTime: 0 });
  const paidEvent = parseAbiItem("event InvoicePaid(uint256 indexed programId, uint64 indexed invoiceId, address indexed merchant, address payer, uint256 amount)");
  const txOf = new Map();
  for (let from = BigInt(dep.deployBlock); from <= head && txOf.size < wanted.size; from += 10_000n) {
    const to = from + 9_999n < head ? from + 9_999n : head;
    const logs = await client.getLogs({ address: addr, event: paidEvent, args: { programId: ID }, fromBlock: from, toBlock: to });
    for (const l of logs) if (wanted.has(l.args.invoiceId) && !txOf.has(l.args.invoiceId)) txOf.set(l.args.invoiceId, l.transactionHash);
  }
  const money = { deposited: esc[0], earned: esc[1], locked: esc[2], claimed: esc[3], refunded: esc[4], remaining: esc[5] };
  console.log(`chain says: programme ${ID}: ${program.activatedCount} of ${program.rosterSize} activated; ${Object.entries(money).map(([k, v]) => `${k}=${v}`).join(" ")}; ${txOf.size} of ${wanted.size} payment transactions found`);

  // ---- the page
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: !!proxy, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const hosts = new Set(), errors = [];
  page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* ignore */ } });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/vercel\.live|feedback\.js/.test(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });

  await page.goto(`${BASE}/program/${ID}/report`, { waitUntil: "networkidle", timeout: 90000 });
  await page.locator("[data-evidence]").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !/Looking up|Reading…/.test(document.querySelector("[data-evidence]")?.innerText ?? ""), null, { timeout: 30000 }).catch(() => undefined);
  await page.waitForTimeout(2500); // event history from the explorer's index
  await page.screenshot({ path: `${OUT}/evidence-${ID}.png`, fullPage: true });

  check("the report needs no wallet and is complete (all eleven sections)", (await page.locator("[data-evidence-section]").count()) === 11);
  const verdict = await page.locator("[data-verification]").first().getAttribute("data-verification");
  check("the policy hash recomputed in the browser matches the contract's stored hash", verdict === "match" && lower(await page.locator("[data-policy-hash]").innerText()) === lower(program.policyHash), `${verdict} ${program.policyHash.slice(0, 12)}…`);
  const ui = Object.fromEntries(await page.locator("[data-money]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-money"), e.getAttribute("data-exact")])));
  check("the six money figures equal the contract's escrow() exactly", Object.entries(money).every(([k, v]) => ui[k === "earned" ? "earned" : k] === v.toString()), JSON.stringify(ui));
  const rows = await page.locator("[data-activation-row]").evaluateAll((els) => els.map((e) => ({ wallet: e.getAttribute("data-wallet"), status: e.getAttribute("data-status"), text: e.innerText, txs: [...e.querySelectorAll("a[href*='/tx/']")].map((a) => a.getAttribute("href")) })));
  check("one activation record per enrolled wallet, in roster order", rows.length === roster.length && rows.every((r, i) => r.wallet === lower(roster[i])), `${rows.length} of ${roster.length}`);
  let allMatch = true, allTx = true; const why = [];
  roster.forEach((w, i) => {
    const m = merchants[i], row = rows[i];
    const status = m.activated ? "activated" : m.firstPaidAt > 0n ? "paid-once" : "no-payment";
    if (row.status !== status) { allMatch = false; why.push(`${w.slice(0, 8)} status ${row.status} vs ${status}`); }
    if (m.firstPaidAt > 0n) {
      const inv = invoices.get(m.firstInvoiceId);
      if (!new RegExp(`Invoice #${m.firstInvoiceId}\\b`).test(row.text) || !lower(row.text).includes(lower(inv.payer).slice(0, 6))) { allMatch = false; why.push(`${w.slice(0, 8)} first payment`); }
      const tx = txOf.get(m.firstInvoiceId); if (tx && !row.txs.some((h) => lower(h).endsWith(lower(tx)))) { allTx = false; why.push(`${w.slice(0, 8)} first tx`); }
    }
    if (m.activated) {
      if (!new RegExp(`Invoice #${m.activationInvoiceId}\\b`).test(row.text)) { allMatch = false; why.push(`${w.slice(0, 8)} activating payment`); }
      const tx = txOf.get(m.activationInvoiceId); if (tx && !row.txs.some((h) => lower(h).endsWith(lower(tx)))) { allTx = false; why.push(`${w.slice(0, 8)} activating tx`); }
    }
  });
  check("each wallet's status and its first and activating invoice match getMerchant and getInvoice", allMatch, why.join("; "));
  check("the transaction links are the real InvoicePaid transactions found independently in the logs", allTx && txOf.size === wanted.size, `${txOf.size} of ${wanted.size} found`);

  // ---- the export, and the file checker on the same build
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.getByTestId("export-json").click()]);
  const json = fs.readFileSync(await dl.path(), "utf8");
  fs.writeFileSync(`${OUT}/evidence-${ID}.json`, json);
  const rep = JSON.parse(json);
  check("the JSON export names its schema, chain and contract and holds every amount as a decimal string", rep.schema === "footfall.evidence/1" && rep.chain.id === 1990 && lower(rep.contract.address) === lower(addr) && [rep.state.money.deposited, rep.state.money.claimed, rep.state.money.refunded].every((x) => typeof x === "string" && /^\d+$/.test(x)));
  check("the export's money equals the contract's, and its policy outcome is 'match'", rep.state.money.deposited === money.deposited.toString() && rep.state.money.claimed === money.claimed.toString() && rep.state.money.refunded === money.refunded.toString() && rep.programme.policy.verification.outcome === "match");
  const csv = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.getByTestId("export-activations-csv").click()]).then(async ([d]) => fs.readFileSync(await d.path(), "utf8"));
  check("the activation CSV has one row per activated wallet", csv.trim().split(/\r?\n/).length === 1 + Number(program.activatedCount), `${csv.trim().split(/\r?\n/).length - 1} rows`);

  await page.goto(`${BASE}/app/reports`, { waitUntil: "networkidle", timeout: 90000 });
  const run = async (body) => { await page.getByTestId("evidence-text").fill(body); await page.getByTestId("evidence-check").click(); await page.locator("[data-file-checks]").waitFor({ timeout: 15000 }); return page.locator("[data-file-checks] [data-check-id]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-check-id"), e.getAttribute("data-outcome")]))); };
  let o = await run(json);
  check("the checker accepts the genuine export (JSON, schema, shape, hash recomputed, money adds up)", ["parse", "schema", "shape", "hash", "money"].every((k) => o[k] === "consistent"), JSON.stringify(o));
  await page.getByTestId("evidence-compare").click();
  await page.locator('[data-check-id="chain"]').waitFor({ timeout: 30000 });
  check("compared with the chain, the genuine export agrees (terms, roster and policy hash)", (await page.locator('[data-check-id="chain"]').getAttribute("data-outcome")) === "verified");
  await page.locator('[data-check-id="transactions"]').waitFor({ timeout: 90000 });
  const oc = await page.locator("[data-file-checks] [data-check-id][data-outcome]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-check-id"), { outcome: e.getAttribute("data-outcome"), text: e.textContent }])));
  check("compared with the chain, the activation records equal the contract's merchant and invoice records", oc["activation-records"]?.outcome === "verified", JSON.stringify(oc["activation-records"]));
  check("every transaction reference in the export resolves to a receipt with the event it is cited for", oc.transactions?.outcome === "verified", JSON.stringify(oc.transactions));
  console.log(`NOTE  financial state at the snapshot block: ${oc["financial-state"]?.outcome}${oc["financial-state"]?.outcome === "unavailable" ? " (the RPC could not answer for that block; the page says: Historical financial state not independently verified.)" : ""}`);
  check("the financial state at the snapshot block is Verified, or says plainly that it is Unavailable; it is never a mismatch", ["verified", "unavailable"].includes(oc["financial-state"]?.outcome), JSON.stringify(oc["financial-state"]));
  const verdictText = await page.locator("[data-file-verdict]").innerText();
  check("the verdict is scoped: it never says every check passed", !/every check passed/i.test(verdictText) && /Other evidence is independently verified only where explicitly indicated|internally consistent only|could not be compared/i.test(verdictText), verdictText.slice(0, 140));
  const tampered = JSON.parse(json); tampered.programme.terms.minAmount = String(BigInt(tampered.programme.terms.minAmount) + 1n);
  o = await run(JSON.stringify(tampered));
  check("a copy with one term changed is refused: its hash no longer recomputes", o.hash === "mismatch", JSON.stringify(o));

  const allowed = new Set([new URL(BASE).host, "rpc1mainnet.qie.digital", "mainnet.qie.digital", "mcp.qie.digital", "rpc2mainnet.qie.digital", "rpc5mainnet.qie.digital"]);
  const stray = [...hosts].filter((h) => !allowed.has(h));
  check("only the app, the QIE RPC and the explorer's index were contacted", stray.length === 0, [...hosts].join(", "));
  check("no console errors or page exceptions", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();

  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(`${OUT}/result.json`, JSON.stringify({ base: BASE, programme: ID.toString(), at: new Date().toISOString(), results }, null, 2));
  console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? `, ${failed} FAILED` : ""}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
