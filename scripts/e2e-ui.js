/**
 * Browser test of the UI against a local hardhat node. The injected wallet is a thin EIP-1193 shim that
 * forwards JSON-RPC to the node's unlocked test accounts (no keys). Usage: see scripts/e2e-ui.sh.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE ?? "http://localhost:3000";
const RPC = "http://127.0.0.1:8545";
const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
const [funder, builder, outsider, customer, , m1, m2, m3, m4, m5] = seed.accounts;
const shots = process.env.SHOTS || "/tmp/shots";
fs.mkdirSync(shots, { recursive: true });
let fails = 0;
const check = (n, ok, d = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? "  " + d : ""}`); if (!ok) fails++; };
const rpc = async (method, params = []) => (await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;

async function newPage(browser, account, viewport) {
  const ctx = await browser.newContext({ viewport: viewport ?? { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.exposeFunction("__rpc", async (method, params) => {
    const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
    return r.result;
  });
  await page.addInitScript((acct) => {
    let authorised = false;
    window.ethereum = { request: async ({ method, params }) => {
      if (method === "eth_requestAccounts") { authorised = true; return [acct]; }
      if (method === "eth_accounts") return authorised ? [acct] : [];
      return window.__rpc(method, params ?? []);
    }, on() {} };
  }, account);
  page.on("pageerror", (e) => { console.log("PAGEERROR", e.message); fails++; });
  return page;
}
const text = (p) => p.locator("body").innerText();

(async () => {
  const browser = await chromium.launch();
  // ---- funder creates programme
  const f = await newPage(browser, funder);
  await f.goto(`${BASE}/create`);
  await f.getByRole("button", { name: "Connect wallet" }).first().click();
  await f.fill("#b", builder);
  await f.fill("#r", [m1, m2, m3, m4, m5].join("\n"));
  await f.fill("#g", "60"); await f.selectOption('select[aria-label="Interval unit"]', "minutes");
  await f.screenshot({ path: `${shots}/create-desktop.png`, fullPage: true });
  check("create: approve disabled before consent", await f.getByRole("button", { name: /1\. Approve/ }).isDisabled());
  await f.getByRole("checkbox").check();
  await f.getByRole("button", { name: /1\. Approve/ }).click();
  await f.getByText("1. Approved").waitFor({ timeout: 20000 });
  check("create: approval confirmed", true);
  await f.getByRole("button", { name: /2\. Create/ }).click();
  await f.getByText(/Programme #?\s*1/).waitFor({ timeout: 20000 }).catch(() => {});
  await f.getByRole("link", { name: "Open dashboard" }).waitFor({ timeout: 20000 });
  check("create: programme created", true, (await text(f)).match(/Programme\s+#?\d+ created/)?.[0] ?? "");
  await f.getByRole("link", { name: "Open dashboard" }).click();
  await f.getByText("Activated 0").waitFor({ timeout: 20000 });
  check("dashboard: Activated 0 of 5 enrolled wallets", /Activated 0 of 5 enrolled wallets/.test(await text(f)));
  check("dashboard: policy hash shown", /0x[0-9a-f]{64}/.test(await text(f)));
  await f.screenshot({ path: `${shots}/dashboard-0.png`, fullPage: true });

  // ---- non-enrolled wallet is told it is not enrolled
  const o = await newPage(browser, outsider);
  await o.goto(`${BASE}/program/1/merchant`);
  await o.getByRole("button", { name: "Connect wallet" }).first().click();
  await o.getByText(/is not enrolled in this programme/).waitFor({ timeout: 20000 });
  check("merchant view: non-enrolled wallet warned", true);
  await o.getByRole("button", { name: "Create invoice" }).click({ force: true, timeout: 3000 }).catch(() => {});
  check("merchant view: no invoice created by outsider", !/Invoice #\d+ is ready/.test(await text(o)));

  // ---- merchants create invoices; customer pays; repeat after the interval
  const links = {};
  async function invoiceFor(m) {
    const p = await newPage(browser, m);
    await p.goto(`${BASE}/program/1/merchant`);
    await p.getByRole("button", { name: "Connect wallet" }).first().click();
    await p.fill("#amt", "1");
    await p.getByRole("button", { name: "Create invoice" }).click();
    await p.getByText(/Invoice #\d+ is ready/).waitFor({ timeout: 20000 });
    const link = await p.locator("p.mono.break-all").innerText();
    if (m === m1) await p.screenshot({ path: `${shots}/merchant-invoice.png`, fullPage: true });
    await p.context().close();
    return link;
  }
  async function pay(link, shot) {
    const c = await newPage(browser, customer, shot ? { width: 390, height: 800 } : undefined);
    await c.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
    await c.getByRole("button", { name: "Connect wallet" }).first().click();
    if (shot) await c.screenshot({ path: `${shots}/checkout-mobile.png`, fullPage: true });
    await c.getByRole("button", { name: /Approve and pay/ }).click();
    await c.getByText(/Receipt\./).waitFor({ timeout: 30000 });
    const ok = /Paid/.test(await text(c));
    await c.context().close();
    return ok;
  }
  const first = {};
  for (const m of [m1, m2]) { first[m] = await invoiceFor(m); check(`merchant ${m.slice(0, 8)}: invoice link created`, /\/pay\/1\/\d+$/.test(first[m]), first[m].replace(/^https?:\/\/[^/]+/, "")); }
  check("checkout: first payment m1 (mobile layout) shows receipt", await pay(first[m1], true));
  check("checkout: first payment m2", await pay(first[m2]));
  await rpc("evm_increaseTime", [3700]); await rpc("evm_mine");
  for (const m of [m1, m2]) { const l = await invoiceFor(m); check(`repeat payment ${m.slice(0, 8)}`, await pay(l)); }

  // ---- dashboard: tier 1 earned, claim
  await f.reload();
  await f.getByRole("button", { name: "Connect wallet" }).first().click(); // shim forgets authorisation on reload
  await f.getByText("Activated 2").waitFor({ timeout: 20000 });
  check("dashboard: Activated 2 of 5 enrolled wallets", /Activated 2 of 5 enrolled wallets/.test(await text(f)));
  await f.getByRole("button", { name: "Claim to builder" }).waitFor({ timeout: 20000 });
  check("dashboard: tier 1 Earned, tier 2 Locked", /Earned/.test(await text(f)) && /Locked/.test(await text(f)));
  await f.locator("li button[aria-expanded]").first().click();
  await f.getByText("Qualifying payment 2 (activation)").waitFor({ timeout: 10000 });
  check("evidence view: both qualifying receipts with tx links", (await f.locator("a:has-text('transaction')").count()) >= 2);
  await f.screenshot({ path: `${shots}/dashboard-earned.png`, fullPage: true });
  const bal = async (a) => BigInt(await rpc("eth_call", [{ to: seed.token, data: "0x70a08231" + a.slice(2).padStart(64, "0") }, "latest"]));
  const before = await bal(builder);
  await f.getByRole("button", { name: "Claim to builder" }).click();
  await f.getByText(/Confirmed: Claim tier 1/).waitFor({ timeout: 20000 });
  check("claim: confirmed state with explorer link", (await f.locator("a:has-text('View on explorer')").count()) === 1);
  check("claim: builder received 5 tokens", (await bal(builder)) - before === 5000000n);
  await f.getByText("Claimed").first().waitFor({ timeout: 20000 });

  // ---- mobile dashboard + integrate page + paid invoice cannot be paid again
  const mob = await newPage(browser, funder, { width: 390, height: 800 });
  await mob.goto(`${BASE}/program/1`); await mob.getByText("Activated 2").waitFor({ timeout: 20000 });
  check("mobile: no horizontal overflow", await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await mob.screenshot({ path: `${shots}/dashboard-mobile.png`, fullPage: true });
  const again = await newPage(browser, customer);
  await again.goto(first[m1].replace(/^https?:\/\/[^/]+/, BASE));
  await again.getByText(/Paid .* by/).waitFor({ timeout: 20000 });
  check("checkout: paid invoice shows paid state, no pay button", (await again.getByRole("button", { name: /Approve and pay/ }).count()) === 0);
  await again.goto(`${BASE}/integrate`);
  check("integrate: shows contract address", (await text(again)).toLowerCase().includes(seed.footfall.toLowerCase()));

  await browser.close();
  console.log(fails === 0 ? "\nALL UI CHECKS PASSED" : `\n${fails} UI CHECK(S) FAILED`);
  process.exit(fails === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
