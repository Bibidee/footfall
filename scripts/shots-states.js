/**
 * Captures interaction states that a plain page load cannot show: filled form, expanded evidence, tooltip,
 * wallet prompt and pending states (the shim holds the wallet call open), a created invoice with its QR code,
 * and a completed payment. Run against a seeded local chain (see scripts/dev-seeded.sh).
 * Usage: SEED=seed.json OUT=dir node scripts/shots-states.js
 */
const { chromium } = require("playwright");
const fs = require("fs");
const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
const A = seed.accounts;
const OUT = process.env.OUT || "/tmp/shots-states";
const BASE = process.env.BASE ?? "http://localhost:3000";
fs.mkdirSync(OUT, { recursive: true });
const RPC = "http://127.0.0.1:8545";
const rpc = async (m, p = []) => (await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) })).json()).result;

async function ctxFor(browser, account, viewport, holdMs = 0) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.exposeFunction("__rpc", async (method, params) => {
    if (method === "eth_sendTransaction" && holdMs) await new Promise((r) => setTimeout(r, holdMs));
    const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
    return r.result;
  });
  await page.addInitScript((a) => {
    let ok = false;
    window.ethereum = { request: async ({ method, params }) => (method === "eth_requestAccounts" ? ((ok = true), [a]) : method === "eth_accounts" ? (ok ? [a] : []) : window.__rpc(method, params ?? [])), on() {} };
  }, account);
  return { ctx, page };
}
const D = { width: 1280, height: 900 }, M = { width: 390, height: 844 };
const shot = (page, name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });

(async () => {
  const browser = await chromium.launch();
  const acct = await rpc("eth_accounts");

  // 1. programme with evidence open + tooltip on a mark
  {
    const { ctx, page } = await ctxFor(browser, A.outsider, D);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor();
    await page.waitForTimeout(900);
    await page.locator("[data-ledger-row]").first().click();
    await page.getByText("Payment 2 · activation").waitFor();
    await page.waitForTimeout(500);
    await page.locator("[data-ledger-row]").nth(1).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -140));
    await page.locator("[data-ledger-row]").nth(1).locator("span[class*=\"-translate-x-1/2\"][class*=\"-translate-y-1/2\"]").first().hover();
    await page.waitForTimeout(600);
    await shot(page, "programme-evidence-tooltip");
    await ctx.close();
  }
  // 2. create: filled form, economic check, consent
  {
    const { ctx, page } = await ctxFor(browser, A.funder, D);
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Connect wallet$/ }).first().click();
    await page.getByRole("button", { name: "Fill a 7-day pilot" }).click();
    await page.fill("#builder", A.builder);
    await page.fill("#roster", [A.m1, A.m2, A.m3, A.m4, A.m5].join("\n"));
    await page.getByRole("checkbox").check();
    await page.waitForTimeout(700);
    await shot(page, "create-filled", { fullPage: true });
    await ctx.close();
  }
  // 3. merchant: create an invoice, QR visible
  let link;
  {
    const { ctx, page } = await ctxFor(browser, A.m4, D);
    await page.goto(`${BASE}/program/${seed.pilotId}/merchant`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Connect wallet$/ }).first().click();
    await page.getByRole("button", { name: "Create invoice" }).waitFor();
    await page.fill("#amount", "0.5");
    await page.getByRole("button", { name: "Create invoice" }).click();
    await page.getByText(/is ready to share/).waitFor({ timeout: 30000 });
    await page.locator("img[alt='QR code for the payment link']").waitFor();
    link = (await page.locator("p.font-mono.break-all").first().innerText()).trim();
    await page.waitForTimeout(700);
    await shot(page, "merchant-invoice-qr", { fullPage: true });
    await ctx.close();
  }
  // 4. checkout on a phone: ready, wallet prompt (held), confirming, paid
  {
    const { ctx, page } = await ctxFor(browser, A.customer2, M, 2500);
    await page.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Connect wallet to pay/ }).click();
    const allow = page.getByRole("button", { name: /1\. Allow Footfall/ });
    await allow.waitFor();
    await page.waitForTimeout(500);
    await shot(page, "checkout-mobile-ready");
    await allow.click();
    await page.getByText("Confirm in your wallet…").waitFor();
    await page.waitForTimeout(400);
    await shot(page, "checkout-mobile-wallet-prompt");
    await page.getByText(/Confirming on QIE…|Waiting for confirmation/).first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    await shot(page, "checkout-mobile-confirming");
    const pay = page.getByRole("button", { name: /Pay 0\.5/ }).and(page.locator(":not([disabled])"));
    await pay.waitFor({ timeout: 30000 });
    await pay.click();
    await page.getByText("The merchant received exactly").waitFor({ timeout: 40000 });
    await page.waitForTimeout(800);
    await shot(page, "checkout-mobile-paid", { fullPage: true });
    await ctx.close();
  }
  // 5. mobile programme ledger (evidence open)
  {
    const { ctx, page } = await ctxFor(browser, A.outsider, M);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor();
    await page.waitForTimeout(900);
    await page.locator("[data-ledger-row]").first().click();
    await page.getByText("Payment 2 · activation").waitFor();
    await page.waitForTimeout(500);
    const box = await page.locator("section[aria-label='Programme ledger']").boundingBox();
    await shot(page, "programme-mobile-ledger", { clip: { x: 0, y: Math.max(0, box.y - 10), width: 390, height: Math.min(1500, box.height + 20) }, fullPage: true });
    await ctx.close();
  }
  await browser.close();
  console.log("states captured:", fs.readdirSync(OUT).join(", "));
})().catch((e) => { console.error(e); process.exit(1); });
