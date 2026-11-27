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

// A stand-in for QIE's read-only name lookup (the app is built with NEXT_PUBLIC_QIE_ID_URL pointing here; see e2e-ui.sh).
const QIE_ID_PORT = Number(process.env.QIE_ID_PORT ?? 8547);
const qieHits = [];
const qieNames = { [A.m1.toLowerCase()]: "demo-shop.qie", [A.customer.toLowerCase()]: "regular.qie" };
const qieServer = require("http").createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, accept, mcp-session-id, mcp-protocol-version");
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const rpcReq = JSON.parse(body || "{}");
    const address = rpcReq.params?.arguments?.address ?? "";
    qieHits.push(address.toLowerCase());
    const name = qieNames[address.toLowerCase()] ?? null;
    res.setHeader("content-type", "text/event-stream");
    res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: rpcReq.id, result: { content: [{ type: "text", text: JSON.stringify({ status: "ok", address, name }) }] } })}\n\n`);
  });
});

(async () => {
  await new Promise((r) => qieServer.listen(QIE_ID_PORT, "127.0.0.1", r));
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

  // A2b: QIE ID names (readability only): lazy, one wallet at a time, always beside the address
  {
    const { ctx, page } = await open(browser);
    qieHits.length = 0;
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    check("QIE ID: viewing a programme looks up nobody (lookups wait for an opened wallet)", qieHits.length === 0, `lookups=${qieHits.length}`);
    await page.locator("[data-ledger-row]").first().click();
    await page.getByText("demo-shop.qie").waitFor({ timeout: 10000 });
    check("QIE ID: opening one wallet looks up that wallet only", qieHits.length === 1 && qieHits[0] === A.m1.toLowerCase(), JSON.stringify(qieHits));
    const panel = (await page.locator("li[id^='wallet-']").first().innerText()).replace(/\s+/g, " ");
    check("QIE ID: the name is shown beside the full address, which stays visible", /demo-shop\.qie\s*·\s*Wallet|Wallet\s+demo-shop\.qie\s*·\s*0x[0-9a-fA-F]{40}/.test(panel), panel.slice(0, 120));
    await page.locator("[data-ledger-row]").nth(1).click();
    await page.waitForTimeout(800);
    check("QIE ID: a wallet with no name shows its address only", qieHits.length === 2 && !/demo-shop\.qie/.test(await page.locator("li[id^='wallet-']").nth(1).innerText()), `lookups=${qieHits.length}`);
    await axe(page, "programme (QIE ID shown)");
    await ctx.close();
    const c = await open(browser, { account: A.customer });
    await c.page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await connect(c.page);
    await c.page.getByText("regular.qie").first().waitFor({ timeout: 10000 });
    check("QIE ID: the connected wallet's name replaces its short address in the header", /regular\.qie/.test(await c.page.locator("header").first().innerText()));
    await c.ctx.close();
  }

  // A3: scale. Invoice spam and many payments must not change what the dashboard reads (see test/History.test.ts for the unit proof).
  {
    const { toFunctionSelector } = require("viem");
    const GET_INVOICE = toFunctionSelector("getInvoice(uint256,uint64)");
    const measure = async (url, opts = {}) => {
      const { ctx, page } = await open(browser, opts);
      const calls = [];
      page.on("request", (r) => {
        if (r.url().replace(/\/$/, "") !== RPC || r.method() !== "POST") return;
        try { const b = JSON.parse(r.postData() || "[]"); for (const c of Array.isArray(b) ? b : [b]) calls.push(c); } catch {}
      });
      await page.goto(url, { waitUntil: "networkidle" });
      if (opts.connect) await connect(page);
      await page.locator("[data-ledger-row]").first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(1500); // event history arrives after the state the page first draws
      return { ctx, page, calls };
    };
    const invoiceReads = (calls) => calls.filter((c) => c.method === "eth_call" && String((c.params?.[0]?.data ?? c.params?.[0]?.input) || "").startsWith(GET_INVOICE)).length;

    const quiet = await measure(`${BASE}/program/${seed.pilotId}`);
    const spam = await measure(`${BASE}/program/${seed.spamId}`);
    const t = await text(spam.page);
    const shownEvents = Number((/Show all (\d+) events/.exec(t) ?? [])[1]);
    check("scale: spam programme dashboard draws five rows", (await spam.page.locator("[data-ledger-row]").count()) === 5);
    check("scale: activity lists payments, activations and tiers (32 events), not 200 spam invoices", shownEvents === 32, `events=${shownEvents}`);
    check("scale: a wallet with 24 extra payments draws a bounded number and says how many are not drawn", /\+16/.test(await spam.page.locator("[data-ledger-row]").nth(1).innerText().catch(() => "")) || /\+16/.test(t));
    check("scale: no invoice is read except each wallet's first and activating payment (4 reads for 228 invoices)", invoiceReads(spam.calls) === 4, `getInvoice reads=${invoiceReads(spam.calls)}`);
    check("scale: the spam programme costs a bounded number of RPC calls", spam.calls.length <= 100, `calls=${spam.calls.length} (quiet programme: ${quiet.calls.length})`);
    console.log(`      scale: dashboard RPC calls: quiet programme ${quiet.calls.length}, spam programme ${spam.calls.length}; getInvoice reads ${invoiceReads(quiet.calls)} and ${invoiceReads(spam.calls)}`);
    await quiet.ctx.close(); await spam.ctx.close();

    const spammer = await measure(`${BASE}/program/${seed.spamId}/merchant`, { account: A.m3, connect: true });
    await spammer.page.getByText(/Showing your newest 25 of 200 invoices/).waitFor({ timeout: 30000 }).catch(() => undefined);
    const listed = await spammer.page.locator("#invoices + ul > li, #invoices ~ ul > li").count();
    check("scale: the spamming merchant's console lists its newest 25 of 200 invoices and says so", /Showing your newest 25 of 200 invoices/.test(await text(spammer.page)) && listed === 25, `listed=${listed}`);
    check("scale: the console reads 25 invoices (plus the 4 the ledger needs), not 200", invoiceReads(spammer.calls) <= 29, `getInvoice reads=${invoiceReads(spammer.calls)}`);
    await axe(spammer.page, "merchant console (spam)");
    await spammer.ctx.close();
  }

  // A4: response headers and CSP enforcement (E2E_PROD=1 when running against `next start`, where eval is also refused)
  {
    const { ctx, page } = await open(browser);
    const res = await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const h = res.headers();
    const csp = h["content-security-policy"] ?? "";
    const rpcOrigin = new URL(RPC).origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    check("security: a Content-Security-Policy limits scripts, frames, objects and connections", /default-src 'self'/.test(csp) && /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && new RegExp(`connect-src[^;]*${rpcOrigin}`).test(csp), csp.slice(0, 90));
    if (process.env.E2E_PROD) check("security: the production policy allows no eval and no wildcard connection", !/unsafe-eval/.test(csp) && !/connect-src[^;]*\*/.test(csp));
    check("security: nosniff, no framing, strict referrer, locked-down permissions, no X-Powered-By",
      h["x-content-type-options"] === "nosniff" && h["x-frame-options"] === "DENY" && /strict-origin/.test(h["referrer-policy"] ?? "") && /camera=\(\)/.test(h["permissions-policy"] ?? "") && !h["x-powered-by"]);
    // Prove the policy (not the sandbox's own network rules) is what refuses: the browser must report a CSP violation.
    const before = consoleErrors.length;
    const conn = await page.evaluate(() => new Promise((resolve) => {
      document.addEventListener("securitypolicyviolation", (e) => resolve(`${e.violatedDirective}:${e.blockedURI}`), { once: true });
      fetch("https://example.com/", { mode: "no-cors" }).catch(() => {});
      setTimeout(() => resolve("none"), 3000);
    }));
    check("security: a connection to an origin the policy does not name is refused by the policy itself", /^connect-src/.test(conn), conn);
    // Does the browser enforce the policy string we ship? A same-origin test page carrying that exact header tries eval and a foreign script.
    await page.route(`${BASE}/__csp-test`, (route) => route.fulfill({
      status: 200, contentType: "text/html", headers: { "content-security-policy": csp },
      body: `<!doctype html><title>t</title><script>window.__v = [];
        document.addEventListener("securitypolicyviolation", function (e) { window.__v.push(e.violatedDirective + ":" + e.blockedURI); });
        try { eval("1+1"); window.__eval = "ran"; } catch (e) { window.__eval = "blocked"; }</script>
        <script src="https://example.com/evil.js"></script>`,
    }));
    await page.goto(`${BASE}/__csp-test`, { waitUntil: "load" });
    const t1 = await page.evaluate(() => ({ eval: window.__eval, v: window.__v }));
    if (process.env.E2E_PROD) check("security: eval is refused under the shipped policy", t1.eval === "blocked" && t1.v.some((x) => /^script-src/.test(x) && /eval/.test(x)), JSON.stringify(t1.v));
    check("security: a script from another origin is refused under the shipped policy", t1.v.some((x) => /^script-src(-elem)?:https:\/\/example\.com/.test(x)), JSON.stringify(t1.v));
    // Clickjacking: the real app must refuse to be framed.
    await page.route(`${BASE}/__frame-test`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>f</title><iframe id="f" src="${BASE}/" width="600" height="400"></iframe>` }));
    await page.goto(`${BASE}/__frame-test`, { waitUntil: "load" });
    await page.waitForTimeout(2000);
    const framed = page.frames().find((f) => f !== page.mainFrame());
    check("security: the app refuses to be shown inside another page's frame", !framed || !/^http/.test(framed.url()) || framed.url().startsWith("chrome-error"), framed ? framed.url() : "no frame");
    consoleErrors.splice(before); // the refusals are the point of these checks, not page errors
    hosts.delete("example.com"); // contacted only as the target of requests the policy refused above (the violations prove it), so it is not a host the app talks to
    await ctx.close();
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
  qieServer.close();
  const nonLocal = [...hosts].filter((h) => !new RegExp(`^(localhost:3000|127\\.0\\.0\\.1:8545|127\\.0\\.0\\.1:${QIE_ID_PORT})$`).test(h));
  check("network: only the app, the QIE RPC and the name-lookup stand-in were contacted (no CDN, analytics or font hosts)", nonLocal.length === 0, `hosts=${[...hosts].join(",")}`);
  check("console: no errors or page exceptions across all flows", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(process.env.REPORT || "/tmp/e2e-report.json", JSON.stringify({ results, axeFindings, hosts: [...hosts], consoleErrors }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ""}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
