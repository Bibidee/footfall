/**
 * Screenshot harness: renders pages at representative viewports against a seeded local chain.
 * Usage: SEED=seed.json OUT=dir [ONLY=name1,name2] node scripts/shots.js
 * The injected wallet is a thin EIP-1193 shim that forwards to the node's unlocked accounts (no keys).
 */
const { chromium } = require("playwright");
const fs = require("fs");
const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
const OUT = process.env.OUT || "/tmp/shots";
const BASE = process.env.BASE || "http://localhost:3000";
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
fs.mkdirSync(OUT, { recursive: true });
const A = seed.accounts;
const VP = { desktop: { width: 1280, height: 900 }, tablet: { width: 768, height: 1024 }, mobile: { width: 375, height: 812 } };
const PAGES = [
  ["landing", "/", null],
  ["programme-pilot", `/program/${seed.pilotId}`, null],
  ["programme-rehearsal", `/program/${seed.rehearsalId}`, null],
  ["create", "/create", A.funder],
  ["merchant", `/program/${seed.pilotId}/merchant`, A.m5],
  ["checkout", `/pay/${seed.pilotId}/${seed.unpaidInvoice}`, A.customer],
  ["checkout-paid", `/pay/${seed.pilotId}/1`, null],
  ["integrate", "/integrate", null],
  ["not-found", "/nope", null],
];
(async () => {
  const browser = await chromium.launch();
  for (const [name, path, acct] of PAGES) {
    if (ONLY && !ONLY.includes(name)) continue;
    for (const [vpName, vp] of Object.entries(VP)) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
      if (acct) {
        await page.exposeFunction("__rpc", async (method, params) => {
          const r = await (await fetch("http://127.0.0.1:8545", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
          if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
          return r.result;
        });
        await page.addInitScript((a) => {
          window.ethereum = { request: async ({ method, params }) => (method === "eth_requestAccounts" || method === "eth_accounts" ? [a] : window.__rpc(method, params ?? [])), on() {} };
        }, acct);
      }
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(1400); // let the entrance sequence finish
      await page.screenshot({ path: `${OUT}/${name}-${vpName}.png`, fullPage: true });
      console.log(`${name} ${vpName}${errors.length ? "  ERRORS: " + errors.join(" | ") : ""}`);
      await ctx.close();
    }
  }
  await browser.close();
})();
