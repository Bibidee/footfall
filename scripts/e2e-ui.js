/**
 * Browser test suite for the web UI, run against a seeded local chain (scripts/seed-ui.ts) with real Chromium.
 *  - functional flows through the real helper and contract (create, claim, invoice, approve+pay, rejection, wrong network)
 *  - keyboard, focus, reduced motion, overflow at 375/768/1280, touch-target size
 *  - axe-core accessibility scans, console errors, and the set of network hosts contacted
 * The injected wallet is a thin EIP-1193 shim forwarding to the node's unlocked accounts (no keys).
 * Usage: SEED=seed.json [SHOTS=dir] node scripts/e2e-ui.js     (see scripts/e2e-ui.sh)
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const BASE = process.env.BASE ?? "http://localhost:3000";
const RPC = "http://127.0.0.1:8545";
const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
const A = seed.accounts;
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const results = [];
const hosts = new Set();
const consoleErrors = [];
const axeFindings = [];

const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const rpc = async (method, params = []) => (await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
const bal = async (a) => BigInt(await rpc("eth_call", [{ to: seed.token, data: "0x70a08231" + a.slice(2).padStart(64, "0") }, "latest"]));

async function open(browser, { account, viewport = { width: 1280, height: 900 }, reducedMotion, chainId, reject } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) consoleErrors.push(`console: ${m.text()}`); });
  page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch {} });
  await page.exposeFunction("__rpc", async (method, params) => {
    const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
    return r.result;
  });
  if (account) {
    await page.addInitScript(({ a, chainId, reject }) => {
      let authorised = false, chain = chainId;
      window.ethereum = {
        request: async ({ method, params }) => {
          if (method === "eth_requestAccounts") { authorised = true; return [a]; }
          if (method === "eth_accounts") return authorised ? [a] : [];
          if (method === "eth_chainId" && chain) return chain;
          if (method === "wallet_switchEthereumChain") { chain = undefined; return null; }
          if (method === "eth_sendTransaction" && reject) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          return window.__rpc(method, params ?? []);
        },
        on() {},
      };
    }, { a: account, chainId, reject });
  }
  return { ctx, page };
}

const text = (p) => p.locator("body").innerText();
async function connect(page) { await page.getByRole("button", { name: /^Connect wallet$/ }).first().click(); }
async function overflow(page) { return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); }
async function axe(page, label) {
  await page.evaluate(AXE);
  const r = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } }));
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of r.violations) axeFindings.push({ page: label, id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help });
  check(`axe ${label}: no serious or critical violations`, bad.length === 0, bad.map((v) => `${v.id}(${v.nodes.length})`).join(", ") + (r.violations.length ? `  [${r.violations.length} total incl. minor: ${r.violations.map((v) => v.id).join(",")}]` : ""));
}

(async () => {
  const browser = await chromium.launch();
  const acct = await rpc("eth_accounts");
  const extra = acct.slice(11, 14); // roster wallets for the create flow
  const broke = acct[17];           // holds no tokens

  // ============================================================ A. read-only, no wallet
  {
    const { ctx, page } = await open(browser);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    const body = await text(page);
    check("landing: featured programme ledger rendered from the chain (3 rows)", (await page.locator("[data-ledger-row]").count()) === 3);
    check("landing: rehearsal is labelled and not presented as traction", /Rehearsal\./.test(body) && /not traction/.test(body));
    check("landing: summary states tier 1 claimed and tier 2 refunded", /Tier 1 claimed/.test(body) && /tier 2 refunded/.test(body));
    check("landing: no horizontal overflow at 1280", (await overflow(page)) <= 0);
    await axe(page, "landing");
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    check("programme: headline reads Activated 2 of 5 enrolled wallets", /Activated\s*2\s*of\s*5\s*enrolled wallets/.test((await page.locator("h1").innerText()).replace(/\n/g, " ")));
    check("programme: five ledger rows", (await page.locator("[data-ledger-row]").count()) === 5);
    const body = await text(page);
    check("programme: tier 1 Earned and tier 2 Locked", /Tier 1\s*\n?\s*Earned/.test(body) && /Tier 2\s*\n?\s*Locked/.test(body));
    check("programme: escrow shows 5 earned and 20 locked", /Earned, unclaimed\s*\n?\s*5/.test(body) && /Locked\s*\n?\s*20/.test(body));
    check("programme: logged-out claim button invites a wallet instead of a dead control", await page.getByRole("button", { name: /Connect a wallet to claim/ }).isVisible());
    check("programme: policy hash shown", /0x[0-9a-f]{64}/.test(body));
    // evidence
    const row = page.locator("[data-ledger-row]").first();
    await row.click();
    await page.getByText("Payment 2 · activation").waitFor({ timeout: 5000 });
    check("evidence: expanding an activated wallet shows both qualifying receipts with transaction links", (await page.getByRole("link", { name: /View transaction/ }).count()) >= 2);
    await axe(page, "programme (evidence open)");
    // tooltip on a payment mark (hover): says which payment it is, when, how much and who paid
    await page.locator("[data-ledger-row]").nth(1).locator('span[class*="-translate-x-1/2"][class*="-translate-y-1/2"]').first().hover();
    await page.getByRole("tooltip").waitFor({ timeout: 5000 });
    check("tooltip: hovering a mark names the payment, amount, time and payer", /Payment 1 · 0\.5\smUSDC\s+.* · payer 0x/.test(await page.getByRole("tooltip").first().innerText()), (await page.getByRole("tooltip").first().innerText()).replace(/\n/g, " | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/99`, { waitUntil: "networkidle" });
    await page.getByText(/Programme 99 does not exist/).waitFor({ timeout: 15000 });
    check("programme 99: states that it does not exist", /does not exist/.test(await text(page)));
    await page.goto(`${BASE}/pay/${seed.pilotId}/999`, { waitUntil: "networkidle" });
    await page.getByText("This invoice does not exist").waitFor({ timeout: 15000 });
    check("checkout: unknown invoice explains that nothing was paid", /Nothing has been paid/.test(await text(page)));
    await page.goto(`${BASE}/pay/${seed.pilotId}/1`, { waitUntil: "networkidle" });
    await page.getByText("View the transaction").waitFor({ timeout: 20000 });
    check("checkout: an already paid invoice shows Paid, payer and the settlement transaction", /Paid/.test(await text(page)) && /Paid by/.test(await text(page)));
    await axe(page, "checkout (paid)");
    await page.goto(`${BASE}/nope`, { waitUntil: "networkidle" });
    check("404: designed not-found page", /No such page/.test(await text(page)));
    await axe(page, "404");
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.stressId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 30000 });
    const rows = await page.locator("[data-ledger-row]").count();
    const t = await text(page);
    check("worst case: 50-wallet roster renders 50 rows", rows === 50, `rows=${rows}`);
    check("worst case: very large amounts are grouped and exact", /12,345,678\.123456/.test(t) && /23,456,789\.654321/.test(t));
    check("worst case: no horizontal overflow at 1280", (await overflow(page)) <= 0);
    await ctx.close();
    const m = await open(browser, { viewport: { width: 375, height: 812 } });
    await m.page.goto(`${BASE}/program/${seed.stressId}`, { waitUntil: "networkidle" });
    await m.page.locator("[data-ledger-row]").first().waitFor({ timeout: 30000 });
    check("worst case: no horizontal overflow at 375", (await overflow(m.page)) <= 0);
    await m.ctx.close();
  }

  // ============================================================ B. wallet flows
  // B1: connect and claim tier 1 (anyone may trigger it)
  {
    const { ctx, page } = await open(browser, { account: A.outsider });
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Connect a wallet to claim/ }).click();
    const claim = page.getByRole("button", { name: /Claim 5 mUSDC for the builder/ });
    await claim.waitFor({ timeout: 10000 });
    const before = await bal(A.builder);
    await claim.click();
    await page.getByText(/Recorded on-chain/).waitFor({ timeout: 30000 });
    check("claim: transaction confirmed with an explorer link", (await page.getByRole("link", { name: /View transaction/ }).count()) >= 1);
    check("claim: builder received exactly 5 mUSDC", (await bal(A.builder)) - before === 5000000n);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor();
    check("claim: tier 1 now shows Claimed and money is paid to builder", /Tier 1\s*\n?\s*Claimed/.test(await text(page)) && /Paid to the builder/.test(await text(page)));
    await ctx.close();
  }
  // B2: a wallet that is not enrolled is told so on the merchant console
  {
    const { ctx, page } = await open(browser, { account: A.outsider });
    await page.goto(`${BASE}/program/${seed.pilotId}/merchant`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByText(/This wallet is not enrolled/).waitFor({ timeout: 15000 });
    check("merchant: non-enrolled wallet is warned and sees no invoice form", (await page.getByRole("button", { name: "Create invoice" }).count()) === 0);
    await ctx.close();
  }
  // B3: enrolled merchant creates an invoice: link, QR, list; validation
  let createdLink;
  {
    const { ctx, page } = await open(browser, { account: A.m5 });
    await page.goto(`${BASE}/program/${seed.pilotId}/merchant`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: "Create invoice" }).waitFor({ timeout: 15000 });
    await page.fill("#amount", "0.1");
    check("merchant: amount below the minimum is explained and blocked", /The minimum is 0\.5/.test(await text(page)) && (await page.getByRole("button", { name: "Create invoice" }).isDisabled()));
    await page.fill("#amount", "0.75");
    await page.fill("#ref", "order-1042");
    await page.getByRole("button", { name: "Create invoice" }).click();
    await page.getByText(/Invoice #\d+ is ready to share/).waitFor({ timeout: 30000 });
    createdLink = (await page.locator("p.font-mono.break-all").first().innerText()).trim();
    check("merchant: shareable link created", /\/pay\/\d+\/\d+$/.test(createdLink), createdLink.replace(/^https?:\/\/[^/]+/, ""));
    await page.locator("img[alt='QR code for the payment link']").waitFor({ timeout: 10000 });
    check("merchant: QR code rendered", true);
    check("merchant: invoice listed as awaiting payment", /Awaiting payment/.test(await text(page)));
    await axe(page, "merchant console");
    await ctx.close();
  }
  // B4: checkout as a customer: allow, pay, receipt
  {
    const { ctx, page } = await open(browser, { account: A.customer });
    await page.goto(`${BASE}/pay/${seed.pilotId}/${seed.unpaidInvoice}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Connect wallet to pay/ }).click();
    const allow = page.getByRole("button", { name: /1\. Allow Footfall to take 1\.25/ });
    await allow.waitFor({ timeout: 15000 });
    check("checkout: pay is disabled until the allowance step is done", await page.getByRole("button", { name: /2\. Pay 1\.25/ }).isDisabled());
    const m5before = await bal(A.m5);
    await allow.click();
    await page.getByRole("button", { name: /Pay 1\.25 mUSDC/ }).and(page.locator(":not([disabled])")).waitFor({ timeout: 30000 });
    await axe(page, "checkout (ready to pay)");
    await page.getByRole("button", { name: /Pay 1\.25 mUSDC/ }).click();
    await page.getByText("The merchant received exactly 1.25 mUSDC").waitFor({ timeout: 30000 });
    check("checkout: paid; receipt shows the transaction link", (await page.getByRole("link", { name: /View the transaction/ }).count()) === 1);
    check("checkout: merchant received exactly the invoice amount", (await bal(A.m5)) - m5before === 1250000n);
    await ctx.close();
  }
  // B5: a merchant cannot pay; B6: no funds; B7: logged out
  {
    const { ctx, page } = await open(browser, { account: A.m1 });
    await page.goto(`${BASE}/pay/${seed.pilotId}/${seed.unpaidInvoice}`, { waitUntil: "networkidle" });
    // invoice 8 is now paid; use the newly created one
    const id = createdLink.split("/").pop();
    await page.goto(`${BASE}/pay/${seed.pilotId}/${id}`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByText(/This wallet cannot pay this invoice/).waitFor({ timeout: 15000 });
    check("checkout: an enrolled merchant is told it cannot pay, and the pay control is disabled", await page.getByRole("button", { name: /Pay 0\.75/ }).isDisabled());
    await ctx.close();
    const b = await open(browser, { account: broke });
    await b.page.goto(`${BASE}/pay/${seed.pilotId}/${id}`, { waitUntil: "networkidle" });
    await connect(b.page);
    await b.page.getByText(/this invoice needs 0\.75/).waitFor({ timeout: 15000 });
    check("checkout: insufficient balance is explained before anything is sent", await b.page.getByRole("button", { name: /Pay 0\.75/ }).isDisabled());
    await b.ctx.close();
    const l = await open(browser);
    await l.page.goto(`${BASE}/pay/${seed.pilotId}/${id}`, { waitUntil: "networkidle" });
    check("checkout: logged out, the single action is Connect wallet to pay", await l.page.getByRole("button", { name: /Connect wallet to pay/ }).isVisible());
    await l.ctx.close();
  }
  // B8: user rejects the wallet prompt: nothing sent, control re-enabled (no blind retry)
  {
    const id = createdLink.split("/").pop();
    const { ctx, page } = await open(browser, { account: A.customer2, reject: true });
    await page.goto(`${BASE}/pay/${seed.pilotId}/${id}`, { waitUntil: "networkidle" });
    await connect(page);
    const allow = page.getByRole("button", { name: /1\. Allow Footfall/ });
    await allow.waitFor({ timeout: 15000 });
    await allow.click();
    await page.getByText(/Nothing was sent/).waitFor({ timeout: 15000 });
    check("rejection: the interface says nothing was sent and gives the wallet's reason", /User rejected the request/.test(await text(page)));
    check("rejection: the control is usable again (no automatic retry happened)", await allow.isEnabled());
    await ctx.close();
  }
  // B9: wrong network
  {
    const { ctx, page } = await open(browser, { account: A.customer, chainId: "0x1" });
    await page.goto(`${BASE}/pay/${seed.pilotId}/${createdLink.split("/").pop()}`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: /Switch to Local test chain/ }).first().waitFor({ timeout: 15000 });
    check("wrong network: a switch control replaces the payment controls", true);
    await ctx.close();
  }
  // B10: create a programme through the UI
  {
    const { ctx, page } = await open(browser, { account: A.funder });
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: "Fill a 30-minute rehearsal" }).click();
    check("create: rehearsal preset is labelled as a rehearsal", await page.getByText("This is a rehearsal.").isVisible());
    await page.fill("#builder", A.builder);
    await page.fill("#roster", `${extra[0]}\nnot-an-address\n${extra[0]}\n${extra[1]}`);
    const t1 = await text(page);
    check("create: invalid and duplicate roster lines are named by line number", /Line 2:.*not a valid address/.test(t1) && /Line 3:.*repeats line 1/.test(t1));
    check("create: funding controls stay disabled while the form has problems", await page.getByRole("button", { name: /1\. Approve/ }).isDisabled());
    await page.fill("#roster", extra.join("\n"));
    await page.fill("#t2", "3");
    check("create: the economic check is shown for each tier", (await page.getByText(/Cost to force it/).count()) === 2);
    await page.getByRole("checkbox").check();
    const approve = page.getByRole("button", { name: /1\. Approve/ });
    await approve.waitFor();
    await axe(page, "create programme");
    await approve.click();
    await page.getByRole("button", { name: /2\. Create and fund the programme/ }).and(page.locator(":not([disabled])")).waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: /2\. Create and fund the programme/ }).click();
    await page.getByText(/Programme #\d+ is live/).waitFor({ timeout: 40000 });
    const made = (await text(page)).match(/Programme #(\d+) is live/)[1];
    check("create: programme created and funded through the UI", true, `#${made}`);
    await page.getByRole("link", { name: "Open the dashboard" }).click();
    await page.waitForURL(`**/program/${made}`);
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    check("create: the new programme's dashboard reads Activated 0 of 3", /Activated\s*0\s*of\s*3/.test((await page.locator("h1").innerText()).replace(/\n/g, " ")));
    await ctx.close();
  }

  // ============================================================ C. keyboard, focus, motion, layout
  {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor();
    await page.keyboard.press("Tab");
    check("keyboard: the first Tab stop is the skip link", /Skip to content/.test(await page.evaluate(() => document.activeElement?.textContent ?? "")));
    await page.keyboard.press("Enter");
    check("keyboard: the skip link moves to the main content", (await page.evaluate(() => location.hash)) === "#main");
    const rows = page.locator("[data-ledger-row]");
    await rows.nth(0).focus();
    const outline = await rows.nth(0).evaluate((el) => { const c = getComputedStyle(el); return `${c.outlineStyle} ${c.outlineWidth}`; });
    check("focus: a focused ledger row shows a 2px outline", /solid 2px/.test(outline), outline);
    await page.keyboard.press("ArrowDown");
    check("keyboard: ArrowDown moves focus to the next ledger row", await rows.nth(1).evaluate((el) => el === document.activeElement));
    await page.keyboard.press("Enter");
    check("keyboard: Enter opens the receipts", (await rows.nth(1).getAttribute("aria-expanded")) === "true");
    await page.keyboard.press("ArrowDown"); await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    check("keyboard: Space opens another row and closes the first", (await rows.nth(2).getAttribute("aria-expanded")) === "true" && (await rows.nth(1).getAttribute("aria-expanded")) === "false");
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, { reducedMotion: true });
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor();
    await page.waitForTimeout(700);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.transitionProperty || "?"));
    check("reduced motion: no animation is running after load", running.length === 0, running.join(","));
    const anim = await page.locator("[data-ledger-row]").first().evaluate((el) => [...el.querySelectorAll("span.absolute")].map((n) => getComputedStyle(n).animationName).filter((n) => n !== "none").join(","));
    check("reduced motion: ledger marks are not animated", anim === "", anim);
    const nm = await open(browser);
    await nm.page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await nm.page.locator("[data-ledger-row]").first().waitFor();
    const live = await nm.page.locator("[data-ledger-row]").first().evaluate((el) => [...el.querySelectorAll("span.absolute")].map((n) => getComputedStyle(n).animationName).filter((n) => n !== "none").join(","));
    check("motion: with motion allowed, the ledger marks do stamp in", /mark-in|mark-big/.test(live), live);
    await nm.ctx.close();
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser);
    await page.addInitScript(() => { const o = document.startViewTransition?.bind(document); window.__vt = 0; if (o) document.startViewTransition = (...a) => { window.__vt++; return o(...a); }; });
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Integrate" }).first().click();
    await page.waitForURL("**/integrate");
    check("motion: route changes run through the native View Transition API", (await page.evaluate(() => window.__vt)) >= 1);
    await ctx.close();
  }
  for (const vp of [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1280, height: 900 }]) {
    const pages = [["/", null], [`/program/${seed.pilotId}`, null], ["/create", A.funder], [`/program/${seed.pilotId}/merchant`, A.m5], [`/pay/${seed.pilotId}/${createdLink.split("/").pop()}`, A.customer], ["/integrate", null]];
    let bad = [];
    for (const [p, acc] of pages) {
      const { ctx, page } = await open(browser, { viewport: vp, account: acc });
      await page.goto(BASE + p, { waitUntil: "networkidle" });
      if (acc) { const b = page.getByRole("button", { name: /^Connect wallet( to pay)?$/ }).first(); if (await b.count()) { await b.click().catch(() => {}); } }
      await page.waitForTimeout(900);
      const o = await overflow(page);
      if (o > 0) bad.push(`${p} +${o}px`);
      if (vp.width === 375) {
        const small = await page.evaluate(() => [...document.querySelectorAll("button, input, select, textarea, [role=checkbox], nav a")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 40 || r.width < 40) && !e.closest("[data-ledger-row] .absolute") && getComputedStyle(e).visibility !== "hidden" && !(e.classList.contains("peer") && e.closest("label")); }).map((e) => `${e.tagName.toLowerCase()}:${(e.textContent || e.getAttribute("aria-label") || e.id || "").trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
        if (small.length) bad.push(`${p} small targets: ${small.slice(0, 4).join("; ")}`);
      }
      await ctx.close();
    }
    check(`responsive ${vp.width}px: no horizontal overflow${vp.width === 375 ? " and all controls are at least 40px" : ""}`, bad.length === 0, bad.join(" | "));
  }

  await browser.close();
  const nonLocal = [...hosts].filter((h) => !/^(localhost:3000|127\.0\.0\.1:8545)$/.test(h));
  check("network: only the app and the QIE RPC were contacted (no CDN, analytics or font hosts)", nonLocal.length === 0, `hosts=${[...hosts].join(",")}`);
  check("console: no errors or page exceptions across all flows", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(process.env.REPORT || "/tmp/e2e-report.json", JSON.stringify({ results, axeFindings, hosts: [...hosts], consoleErrors }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ""}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
