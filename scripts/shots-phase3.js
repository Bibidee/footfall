/**
 * Screenshots of what Phase 3 changed in the interface.
 *
 *   MODE=mainnet  BASE=http://localhost:3002 PROGRAM=2 OUT=dir node scripts/shots-phase3.js
 *       the real programme run through the UI on QIE mainnet (production build with the mainnet environment)
 *   MODE=local    BASE=http://localhost:3000 SEED=/tmp/seed-ui.json OUT=dir node scripts/shots-phase3.js
 *       a seeded local chain: invoice spam, many payments, a claim, and (if the build points at QIE's real lookup
 *       service) a wallet that holds a QIE ID. The injected wallet forwards to the node's unlocked accounts (no keys).
 */
const { chromium } = require("playwright");
const fs = require("fs");
const MODE = process.env.MODE ?? "local";
const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "/tmp/shots-phase3";
const RPC = "http://127.0.0.1:8545";
fs.mkdirSync(OUT, { recursive: true });

async function open(browser, { account, viewport = { width: 1280, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  if (account) {
    await page.exposeFunction("__rpc", async (method, params) => {
      const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
      if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
      return r.result;
    });
    await page.addInitScript((a) => {
      window.ethereum = { request: async ({ method, params }) => (method === "eth_requestAccounts" || method === "eth_accounts" ? [a] : window.__rpc(method, params ?? [])), on() {} };
    }, account);
  }
  return { ctx, page, errors };
}
// Element shots are taken with the locator so a tall element (an opened panel, a long list) is captured whole, not cut at the viewport.
const shot = async (page, name, opts = {}) => {
  await page.waitForTimeout(1500);
  const file = `${OUT}/${name}.png`;
  if (opts.locator) await opts.locator().screenshot({ path: file });
  else await page.screenshot({ path: file, ...opts });
  console.log("saved", name);
};

(async () => {
  const browser = await chromium.launch();
  if (MODE === "mainnet") {
    const id = process.env.PROGRAM ?? "2";
    // the programme as it stands, from the chain and the explorer index
    let { ctx, page, errors } = await open(browser);
    await page.goto(`${BASE}/program/${id}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 60000 });
    await page.waitForTimeout(4000);
    await shot(page, "mainnet-programme-desktop", { fullPage: true });
    await page.locator("[data-ledger-row]").first().click();
    await page.getByText("Payment 2 · activation").waitFor({ timeout: 10000 });
    await shot(page, "mainnet-programme-evidence", { locator: () => page.locator("section[aria-label='Programme ledger']") });
    if (errors.length) console.log("console errors:", errors);
    await ctx.close();
    ({ ctx, page } = await open(browser, { viewport: { width: 375, height: 812 } }));
    await page.goto(`${BASE}/program/${id}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 60000 });
    await page.waitForTimeout(4000);
    await shot(page, "mainnet-programme-mobile", { fullPage: true });
    await ctx.close();
  } else {
    const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
    const A = seed.accounts;
    const only = process.env.ONLY ? process.env.ONLY.split(",") : null; // spam, console, claim, qie
    const want = (n) => !only || only.includes(n);
    let ctx, page;
    // 1. invoice spam and many payments: the dashboard stays bounded and says what it is not drawing
    if (want("spam")) {
      ({ ctx, page } = await open(browser));
      await page.goto(`${BASE}/program/${seed.spamId}`, { waitUntil: "networkidle" });
      await page.locator("[data-ledger-row]").first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(2500);
      await page.locator("[data-ledger-row]").nth(1).click();
      await page.waitForTimeout(600);
      await shot(page, "local-spam-dashboard", { fullPage: true });
      await ctx.close();
    }
    if (want("console")) {
      // 2. the spamming merchant's console
      ({ ctx, page } = await open(browser, { account: A.m3 }));
      await page.goto(`${BASE}/program/${seed.spamId}/merchant`, { waitUntil: "networkidle" });
      // this shim reports the account from the start (a site that is already authorised), so the page connects by itself
      await page.getByText(/Showing your newest 25 of 200 invoices/).waitFor({ timeout: 30000 });
      const list = page.locator("#invoices").locator("xpath=..");
      await shot(page, "local-spam-merchant-console", { locator: () => list });
      await ctx.close();
    }
    if (want("claim")) {
      // 3. a claim: the receipt stays after the button is gone
      ({ ctx, page } = await open(browser, { account: A.outsider }));
      await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
      const claim = page.getByRole("button", { name: /Claim 5 mUSDC for the builder/ });
      await claim.waitFor({ timeout: 15000 });
      await claim.click();
      await page.getByText(/Confirmed on-chain/).first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(2500); // the state refresh has replaced the button with "Paid to the builder."
      const tiers = page.locator("#tiers").locator("xpath=..");
      await shot(page, "local-claim-receipt", { locator: () => tiers });
      await ctx.close();
    }
    if (want("qie")) {
      // 4. a QIE ID, when this build points at QIE's real lookup service: the stress programme's first wallet holds one
      ({ ctx, page } = await open(browser));
      await page.goto(`${BASE}/program/${seed.stressId}`, { waitUntil: "networkidle" });
      await page.locator("[data-ledger-row]").first().waitFor({ timeout: 30000 });
      await page.locator("[data-ledger-row]").first().click();
      const named = await page.getByText(/\.qie$/).first().waitFor({ timeout: 12000 }).then(() => true, () => false);
      console.log(named ? "QIE ID shown" : "no QIE ID shown (this build does not reach a lookup service)");
      await shot(page, "local-qie-id-evidence", { locator: () => page.locator("li[id^='wallet-']").first() });
      await ctx.close();
    }
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
