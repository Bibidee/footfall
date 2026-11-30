/**
 * The screenshots in README.md and docs/archive/HACKATHON_FINAL_REPORT.md, taken from the final build with real Chromium.
 *
 *   MODE=mainnet BASE=http://localhost:3001 OUT=docs/screens/mainnet node scripts/shots-final.js
 *       REAL MAINNET DATA. A production build configured for QIE Mainnet (web/.env.example), read-only: no wallet, no key, nothing is
 *       signed. Programme #3 is the rehearsal that was created, run and settled on mainnet through this interface (docs/MAINNET_E2E.md).
 *
 *   MODE=local BASE=http://localhost:3000 SEED=/tmp/seed-ui.json OUT=docs/screens/local node scripts/shots-final.js
 *       TEST DATA. A production build pointed at a seeded local chain (scripts/dev-seeded.sh prod) with a stand-in wallet that forwards to
 *       the node's unlocked test accounts. Shown for what needs a connected wallet. Every file name starts with "local-test".
 *
 * ONLY=01,05 limits the run to files whose name starts with one of the prefixes. Behind a proxy the browser needs HTTPS_PROXY.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const MODE = process.env.MODE ?? "mainnet";
const BASE = (process.env.BASE ?? (MODE === "mainnet" ? "http://localhost:3001" : "http://localhost:3000")).replace(/\/$/, "");
const OUT = process.env.OUT ?? `docs/screens/${MODE}`;
const RPC = "http://127.0.0.1:8545";
const PROGRAMME = process.env.PROGRAMME ?? "3";
const proxy = MODE === "mainnet" && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
fs.mkdirSync(OUT, { recursive: true });
const want = (name) => !process.env.ONLY || process.env.ONLY.split(",").some((p) => name.startsWith(p));
const seed = MODE === "local" ? JSON.parse(fs.readFileSync(process.env.SEED ?? "/tmp/seed-ui.json", "utf8")) : undefined;
const A = seed?.accounts;
const log = [];

async function open(browser, { account, width = 1440, height = 900, dsf = 1, reduced = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dsf, reducedMotion: reduced ? "reduce" : "no-preference", ignoreHTTPSErrors: !!proxy });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 160)); });
  if (account) {
    await page.exposeFunction("__rpc", async (method, params) => {
      const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
      if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
      return r.result;
    });
    await page.addInitScript((a) => {
      let authorised = true;
      window.ethereum = {
        isMetaMask: true,
        request: async ({ method, params }) => {
          if (method === "eth_requestAccounts") { authorised = true; return [a]; }
          if (method === "eth_accounts") return authorised ? [a] : [];
          return window.__rpc(method, params ?? []);
        },
        on() {}, removeListener() {},
      };
    }, account);
  }
  return { ctx, page, errors };
}

/** One screenshot: open the path, wait for what proves the page has its data, give fonts and the chain a moment, save. */
async function take(browser, name, path, { wait, extraWait = 2500, full = false, locator, ...viewport } = {}) {
  if (!want(name)) return;
  const { ctx, page, errors } = await open(browser, viewport);
  try {
    await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 90000 });
    for (const w of [].concat(wait ?? [])) await page.locator(w).first().waitFor({ timeout: 45000 }).catch(() => log.push(`${name}: never saw ${w}`));
    await page.waitForTimeout(extraWait);
    const file = `${OUT}/${name}.png`;
    if (locator) await page.locator(locator).first().screenshot({ path: file });
    else await page.screenshot({ path: file, fullPage: full });
    const banner = await page.locator("[data-network-banner]").count();
    console.log(`${name}: saved  banner=${banner}  console=${errors.length ? errors.join(" | ") : "clean"}`);
    if (errors.length) log.push(`${name}: ${errors.join(" | ")}`);
  } catch (e) {
    console.log(`${name}: FAILED ${String(e.message).split("\n")[0]}`);
    log.push(`${name}: FAILED`);
  }
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ proxy });
  if (MODE === "mainnet") {
    const P = `/program/${PROGRAMME}`;
    // ---- the product, read from QIE Mainnet
    await take(browser, "01-landing-desktop", "/", { wait: '[data-replay="done"]' });
    await take(browser, "02-landing-mobile", "/", { width: 390, height: 844, dsf: 2, extraWait: 6000 });
    await take(browser, "03-programme-explorer", "/programmes", { height: 1000, wait: "[data-programme]" });
    await take(browser, "04-programme-dashboard", P, { height: 1500, wait: ["[data-scoreboard]", "[data-ledger-row]"], extraWait: 4000 });
    await take(browser, "05-activation-ledger", `${P}#cohort`, { height: 1250, wait: "[data-wallet-row]", extraWait: 4000 });
    await take(browser, "06-milestones-claim-refund", `${P}#milestones`, { height: 1000, wait: "[data-tier-row]", extraWait: 4000 });
    await take(browser, "07-integrity", `${P}/integrity`, { height: 1500, wait: "[data-integrity-section]", extraWait: 4000 });
    await take(browser, "08-economic-simulator", "/simulator", { height: 1400 });
    await take(browser, "09-evidence-report", `${P}/report`, { height: 1500, wait: ["[data-evidence]", "[data-verification]"], extraWait: 4000 });
    await take(browser, "10-evidence-report-policy", `${P}/report`, { height: 900, wait: ["[data-evidence]", "[data-verification]"], extraWait: 4000, locator: "[data-evidence-section=policy]" });
    await take(browser, "11-payment-receipt-mobile", `/pay/${PROGRAMME}/1`, { width: 390, height: 844, dsf: 2, wait: "[data-receipt]", extraWait: 4000 });
    await take(browser, "12-merchant-workspace-readonly", `${P}/merchant`, { height: 1000, extraWait: 4000 });
    await take(browser, "13-security-and-solvency", "/security", { height: 1900, wait: ["[data-rpc-nodes] [data-node]", "section[data-solvent]"], extraWait: 6000 });
    await take(browser, "14-developer-integration", "/integrate", { height: 1500 });
    await take(browser, "15-evidence-and-reports", "/app/reports", { height: 1000, wait: "[data-reports-list]", extraWait: 4000 });
    await take(browser, "16-wizard-first-stage", "/create", { height: 1100 });
    await take(browser, "17-application-no-wallet", "/app", { height: 1000, extraWait: 4000 });
    await take(browser, "18-error-programme-missing", "/program/999999", { height: 700, wait: "main", extraWait: 3000 });
    await take(browser, "19-error-invoice-missing", `/pay/${PROGRAMME}/999`, { width: 390, height: 844, dsf: 2, extraWait: 3000 });
    await take(browser, "20-programme-dashboard-mobile", P, { width: 390, height: 844, dsf: 2, wait: "[data-scoreboard]", extraWait: 4000 });
  } else {
    const funder = seed.accounts.funder ?? A.funder;
    const P = `/program/${seed.pilotId}`;
    await take(browser, "local-test-01-application-overview", "/app", { account: A.funder, height: 1100, wait: "main", extraWait: 4500 });
    await take(browser, "local-test-02-my-programmes", "/app/programmes", { account: A.funder, height: 1000, wait: "main", extraWait: 4000 });
    await take(browser, "local-test-03-empty-state", "/app/programmes", { account: A.outsider, height: 800, wait: "main", extraWait: 4000 });
    await take(browser, "local-test-04-merchant-workspace", `${P}/merchant?wallet=${A.m3}`, { account: A.m3, height: 1300, wait: "[data-path]", extraWait: 4500 });
    await take(browser, "local-test-05-checkout-ready-mobile", `/pay/${seed.pilotId}/${seed.unpaidInvoice}`, { account: A.customer, width: 390, height: 844, dsf: 2, wait: "[data-steps]", extraWait: 4000 });
    await take(browser, "local-test-06-checkout-wrong-wallet-mobile", `/pay/${seed.pilotId}/${seed.unpaidInvoice}`, { account: A.m1, width: 390, height: 844, dsf: 2, wait: "[data-steps]", extraWait: 4000 });
    await take(browser, "local-test-07-programme-spam-cohort", `/program/${seed.spamId}#cohort`, { height: 1200, wait: "[data-wallet-row]", extraWait: 4500 });
    await take(browser, "local-test-08-stress-programme-50-wallets", `/program/${seed.stressId}`, { height: 1300, wait: "[data-ledger-row]", extraWait: 4500 });
    await take(browser, "local-test-09-evidence-report-pilot", `${P}/report`, { height: 1500, wait: ["[data-evidence]", "[data-verification]"], extraWait: 4500 });
    await take(browser, "local-test-10-integrity-pilot", `${P}/integrity`, { height: 1500, wait: "[data-integrity-section]", extraWait: 4500 });
    // ---- a wizard walked to its review stage with a funder wallet (nothing is sent: the review stage is read-only)
    if (want("local-test-11")) {
      const accounts = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_accounts", params: [] }) })).json();
      const roster = accounts.result.slice(11, 14); // three wallets that are not the funder, the builder or anyone else in the seed
      const { ctx, page, errors } = await open(browser, { account: A.funder, height: 1300 });
      try {
        await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
        await page.locator("[data-preset=rehearsal]").click();
        await page.getByTestId("builder").fill(A.builder);
        await page.getByTestId("next").click();
        await page.getByTestId("roster-bulk").fill(roster.join("\n"));
        await page.getByRole("button", { name: "Add the list" }).click();
        await page.waitForFunction(() => !/looking up/i.test(document.querySelector("[data-roster-count]")?.textContent ?? ""), null, { timeout: 20000 });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${OUT}/local-test-11-wizard-cohort.png` });
        console.log("local-test-11-wizard-cohort: saved");
        for (let i = 0; i < 3; i++) await page.getByTestId("next").click();
        await page.locator("[data-review-terms]").waitFor({ timeout: 15000 });
        await page.waitForTimeout(3500);
        await page.screenshot({ path: `${OUT}/local-test-12-wizard-review.png`, fullPage: false });
        console.log("local-test-12-wizard-review: saved  console=" + (errors.length ? errors.join(" | ") : "clean"));
      } catch (e) { console.log("local-test-11/12 FAILED", String(e.message).split("\n")[0]); log.push("wizard walk failed"); }
      await ctx.close();
    }
    // ---- a deficit, made on the local chain by moving a token out of the escrow and back (test data; the card is what a real shortfall would show)
    if (want("local-test-13")) {
      const rpc = async (method, params = []) => (await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
      const sel = (sig) => require("viem").toFunctionSelector(sig);
      const pad = (a) => a.slice(2).toLowerCase().padStart(64, "0");
      const have = BigInt(await rpc("eth_call", [{ to: seed.token, data: "0x70a08231" + pad(seed.footfall) }, "latest"]));
      const take1 = have > 1_000_000n ? 1_000_000n : have;
      const send = async (from, to, amount) => {
        await rpc("hardhat_impersonateAccount", [from]);
        await rpc("hardhat_setBalance", [from, "0xde0b6b3a7640000"]);
        await rpc("eth_sendTransaction", [{ from, to: seed.token, gas: "0x30000", data: sel("transfer(address,uint256)") + pad(to) + amount.toString(16).padStart(64, "0") }]);
        await rpc("hardhat_stopImpersonatingAccount", [from]);
      };
      const sink = "0x000000000000000000000000000000000000dEaD";
      await send(seed.footfall, sink, take1);
      for (let i = 0; i < 3; i++) await rpc("evm_mine", []);
      await take(browser, "local-test-13-solvency-deficit", "/security", { height: 1000, wait: "section[data-solvent=no]", extraWait: 4000, locator: "section[data-solvent=no]" });
      await send(sink, seed.footfall, take1); // put it back
      for (let i = 0; i < 3; i++) await rpc("evm_mine", []);
    }
  }
  await browser.close();
  console.log(log.length ? `\nnotes:\n  ${log.join("\n  ")}` : "\nall clean");
})().catch((e) => { console.error(e); process.exit(1); });
