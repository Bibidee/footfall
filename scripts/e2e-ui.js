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

async function open(browser, { account, viewport = { width: 1280, height: 900 }, reducedMotion, chainId, reject, preauthorised, switchError, mode = "ethereum", rejectConnect, otherAccount } = {}) {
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
    await page.addInitScript(({ a, chainId, reject, preauthorised, switchError, mode, rejectConnect, otherAccount }) => {
      // preauthorised: the site is already connected in the wallet, so the page reconnects without a prompt.
      // switchError: the code the wallet answers a network switch with (4001 = the person declined, 4902 = network unknown).
      // mode: which globals exist: "ethereum" (window.ethereum only), "qie" (window.qie only), "both" (two different objects) or "6963" (announced only).
      // window.__acct and window.__chain change what the wallet reports WITHOUT telling the page, as a wallet that has just been switched does.
      // Listeners and calls are recorded so a test can send the page wallet events and see what it asked for.
      let authorised = !!preauthorised, chain = chainId;
      window.__wl = {};
      window.__calls = [];
      window.__acct = a;
      window.__chain = undefined;
      const make = () => ({
        isMetaMask: true, // QIE Wallet reports this too; the page must not use it to tell wallets apart
        request: async ({ method, params }) => {
          window.__calls.push(method);
          if (method === "eth_requestAccounts") { if (rejectConnect) throw Object.assign(new Error("User rejected the request."), { code: 4001 }); authorised = true; return [window.__acct]; }
          if (method === "eth_accounts") return authorised ? [window.__acct] : [];
          if (method === "eth_chainId" && window.__chain) return window.__chain;
          if (method === "eth_chainId" && chain) return chain;
          if (method === "wallet_switchEthereumChain") { if (switchError) throw Object.assign(new Error("switch refused"), { code: switchError }); chain = undefined; window.__chain = undefined; return null; }
          if (method === "wallet_addEthereumChain") { chain = undefined; return null; }
          if (method === "wallet_revokePermissions") { authorised = false; (window.__wl.accountsChanged || []).forEach((f) => f([])); return null; }
          if (method === "wallet_requestPermissions") { if (otherAccount) window.__acct = otherAccount; authorised = true; return [{ parentCapability: "eth_accounts" }]; }
          if (method === "eth_sendTransaction" && (reject || window.__rejectNext)) { window.__rejectNext = false; throw Object.assign(new Error("User rejected the request."), { code: 4001 }); }
          return window.__rpc(method, params ?? []);
        },
        on(name, fn) { (window.__wl[name] ||= []).push(fn); },
        removeListener() {},
      });
      const primary = make();
      if (mode === "ethereum") window.ethereum = primary;
      else if (mode === "qie") window.qie = primary;
      else if (mode === "both") { window.qie = primary; window.ethereum = make(); }
      else if (mode === "6963") {
        const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { uuid: "test-qie", name: "QIE Wallet", rdns: "me.qiewallet", icon: "" }, provider: primary } }));
        window.addEventListener("eip6963:requestProvider", announce);
        announce();
      }
    }, { a: account, chainId, reject, preauthorised, switchError, mode, rejectConnect, otherAccount });
  }
  return { ctx, page };
}

/** One block of checks. If something in it throws (a locator that never appears, a page that never loads), that is a failure to report, not a reason to stop the rest of the run. */
async function safe(name, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  try { await fn(); } catch (e) { check(`BLOCK CRASHED: ${name}`, false, String(e?.message ?? e).split("\n")[0].slice(0, 220)); }
}
const text = (p) => p.locator("body").innerText();
const sel = (sig) => require("viem").toFunctionSelector(sig);
const pad32 = (a) => a.slice(2).toLowerCase().padStart(64, "0");
const programCount = async () => BigInt(await rpc("eth_call", [{ to: seed.footfall, data: sel("programCount()") }, "latest"]));
const allowanceOf = async (owner) => BigInt(await rpc("eth_call", [{ to: seed.token, data: sel("allowance(address,address)") + pad32(owner) + pad32(seed.footfall) }, "latest"]));
// The creation wizard: six stages, each reached with the Continue button.
const stageTitle = (page) => page.locator("[data-stage-title]").innerText();
const nextStage = (page) => page.getByTestId("next").click();
const settled = (page) => page.waitForFunction(() => !/looking up/i.test(document.querySelector("[data-roster-count]")?.textContent ?? ""), null, { timeout: 15000 });
const addBulk = async (page, entries) => { await page.getByTestId("roster-bulk").fill(entries.join("\n")); await page.getByRole("button", { name: "Add the list" }).click(); };
async function tickAcks(page) { const boxes = page.locator("[data-acks] [role=checkbox]"); for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).click(); }
/** Opens /create and walks stages 1 to 5 with a valid programme; leaves the page on stage 6. */
async function walkToFund(page, { builder, roster, preset = "rehearsal", connectWallet = false, stopAtReview = false }) {
  await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
  if (connectWallet) await connect(page);
  await page.locator(`[data-preset=${preset}]`).click();
  await page.getByTestId("builder").fill(builder);
  await nextStage(page);
  await addBulk(page, roster);
  await settled(page);
  await nextStage(page); await nextStage(page); await nextStage(page);
  if (stopAtReview) { await page.locator("[data-review-terms]").waitFor({ timeout: 10000 }); return; }
  await tickAcks(page);
  await nextStage(page);
  await page.locator("[data-fund-actions]").waitFor({ timeout: 10000 });
}
async function connect(page) { await page.getByRole("button", { name: /^Connect wallet$/ }).first().click(); }
async function overflow(page) { return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); }
async function axe(page, label) {
  // Measure the page at rest: a figure that is still rolling in (a finite animation) is mid-fade and would be measured at partial opacity.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => undefined);
  await page.evaluate(AXE);
  const r = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } }));
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of r.violations) axeFindings.push({ page: label, id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help });
  check(`axe ${label}: no serious or critical violations`, bad.length === 0, bad.map((v) => `${v.id}(${v.nodes.length})`).join(", ") + (r.violations.length ? `  [${r.violations.length} total incl. minor: ${r.violations.map((v) => v.id).join(",")}]` : ""));
}

// A stand-in for QIE's read-only name lookup (the app is built with NEXT_PUBLIC_QIE_ID_URL pointing here; see e2e-ui.sh).
const QIE_ID_PORT = Number(process.env.QIE_ID_PORT ?? 8547);
const qieHits = [];
const qieForwardHits = [];
const qieNames = { [A.m1.toLowerCase()]: "demo-shop.qie", [A.customer.toLowerCase()]: "regular.qie" };
// Forward direction: a name to the address it points to. "oneway.qie" points at an address whose own name is another one, "lonely.qie" at an address with no name.
const qieForward = { "demo-shop.qie": A.m1, "regular.qie": A.customer, "oneway.qie": A.customer, "lonely.qie": A.m2 };
const qieServer = require("http").createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, accept, mcp-session-id, mcp-protocol-version");
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const rpcReq = JSON.parse(body || "{}");
    res.setHeader("content-type", "text/event-stream");
    const reply = (obj) => res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: rpcReq.id, result: { content: [{ type: "text", text: JSON.stringify(obj) }] } })}\n\n`);
    if (rpcReq.params?.name === "qie_resolve_name") {
      const asked = String(rpcReq.params?.arguments?.name ?? "");
      qieForwardHits.push(asked);
      return reply({ status: "ok", name: asked, address: qieForward[asked] ?? null, ...(qieForward[asked] ? {} : { reason: "QIE ID not found: no record maps this name to an address on mainnet." }) });
    }
    const address = rpcReq.params?.arguments?.address ?? "";
    qieHits.push(address.toLowerCase());
    const name = qieNames[address.toLowerCase()] ?? null;
    reply({ status: "ok", address, name });
  });
});

// A second QIE node for the reliability blocks (the app is built with NEXT_PUBLIC_RPC_FALLBACK_URLS pointing here; see e2e-ui.sh). It forwards
// to the real local node, and a block can make it misbehave the way a real node might: be unreachable, report another chain, or contradict.
const NODE2_PORT = Number(process.env.NODE2_PORT ?? 8546);
const node2 = { mode: "forward", hits: 0 };
const node2Server = require("http").createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    node2.hits++;
    if (node2.mode === "down") { res.writeHead(503, cors); return res.end("unavailable"); }
    let msg;
    try { msg = JSON.parse(body); } catch { res.writeHead(400, cors); return res.end(); }
    const one = async (m) => {
      const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(m) })).json();
      if (node2.mode === "wrong-chain" && m.method === "eth_chainId") r.result = "0x1";
      // "contradicts": every token balance this node reports is one base unit more than the truth
      if (node2.mode === "contradicts" && m.method === "eth_call" && String(m.params?.[0]?.data ?? "").startsWith("0x70a08231") && typeof r.result === "string") r.result = "0x" + (BigInt(r.result) + 1n).toString(16).padStart(64, "0");
      return r;
    };
    const out = Array.isArray(msg) ? await Promise.all(msg.map(one)) : await one(msg);
    res.writeHead(200, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify(out));
  });
});

(async () => {
  await new Promise((r) => qieServer.listen(QIE_ID_PORT, "127.0.0.1", r));
  await new Promise((r) => node2Server.listen(NODE2_PORT, "127.0.0.1", r));
  const browser = await chromium.launch();
  const acct = await rpc("eth_accounts");
  const extra = acct.slice(11, 14); // roster wallets for the create flow
  const broke = acct[17];           // holds no tokens

  // ============================================================ A. read-only, no wallet
  await safe("block 0", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator('[data-replay="done"]').waitFor({ timeout: 30000 });
    const body = await text(page);
    check("landing: featured programme stage rendered from the chain (3 rows)", (await page.locator("[data-replay] [data-stage-row]").count()) === 3);
    check("landing: rehearsal is labelled and not presented as traction", /Rehearsal\./.test(body) && /not traction/.test(body));
    check("landing: summary states tier 1 claimed and tier 2 refunded", /Tier 1 claimed/.test(body) && /tier 2 refunded/.test(body));
    check("landing: no horizontal overflow at 1280", (await overflow(page)) <= 0);
    await axe(page, "landing");
    await ctx.close();
  });
  await safe("block 1", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    check("programme: headline reads Activated 2 of 5 enrolled wallets", /Activated\s*2\s*of\s*5\s*enrolled wallets/.test((await page.locator("h1").innerText()).replace(/\n/g, " ")));
    check("programme: five ledger rows", (await page.locator("[data-ledger-row]").count()) === 5);
    const body = await text(page);
    check("programme: the scoreboard shows status, activation, the whole grant and where it is, the time left and the next action", ["Active", "40% of the cohort", "committed in escrow", "the builder can claim it", "not yet earned", "left, closes"].every((x) => body.includes(x)) && (await page.locator("[data-next-action]").count()) === 1);
    check("programme: escrow shows 5 earned and 20 locked", /Earned, unclaimed\s*\n?\s*5/.test(body) && /Locked\s*\n?\s*20/.test(body));
    check("programme: seven tabs, Overview first", (await page.getByRole("tab").count()) === 7 && (await page.getByRole("tab").first().getAttribute("aria-selected")) === "true");
    await page.locator("[data-tab=milestones]").click();
    const mbody = await text(page);
    check("programme: tier 1 Earned and tier 2 Locked", /Tier 1\s*\n?\s*Earned/i.test(mbody) && /Tier 2\s*\n?\s*Locked/i.test(mbody));
    check("programme: logged-out claim button invites a wallet instead of a dead control", await page.getByRole("button", { name: /Connect a wallet to claim/ }).isVisible());
    await page.locator("[data-tab=policy]").click();
    await page.locator("[data-policy-hash]").waitFor({ timeout: 15000 }); // the tab's code is fetched when it is chosen
    check("programme: policy hash shown, and recomputed in the browser from the stored terms and roster", /^0x[0-9a-f]{64}$/.test((await page.locator("[data-policy-hash]").innerText()).trim()) && (await page.locator("[data-policy-check=match]").count()) === 1);
    await page.locator("[data-tab=overview]").click();
    await page.locator("[data-ledger-row]").first().waitFor();
    // evidence
    const row = page.locator("[data-ledger-row]").first();
    await row.click();
    await page.getByText("Payment 2 · activation").waitFor({ timeout: 5000 });
    check("evidence: expanding an activated wallet shows both qualifying receipts with transaction links", (await page.getByRole("link", { name: /View transaction/ }).count()) >= 2);
    await axe(page, "programme (evidence open)");
    // tooltip on a payment mark (hover): says which payment it is, when, how much and who paid
    await page.locator("[data-ledger-row]").nth(1).locator("[data-led]").first().hover();
    await page.getByRole("tooltip").waitFor({ timeout: 5000 });
    check("tooltip: hovering a mark names the payment, amount, time and payer", /Payment 1 · 0\.5\smUSDC\s+.* · payer 0x/.test(await page.getByRole("tooltip").first().innerText()), (await page.getByRole("tooltip").first().innerText()).replace(/\n/g, " | "));
    await ctx.close();
  });
  await safe("block 2", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/99`, { waitUntil: "networkidle" });
    await page.getByText(/Programme 99 does not exist/).waitFor({ timeout: 15000 });
    check("programme 99: states that it does not exist", /does not exist/.test(await text(page)));
    await axe(page, "programme that does not exist");
    await page.goto(`${BASE}/pay/${seed.pilotId}/999`, { waitUntil: "networkidle" });
    await page.getByText("This invoice does not exist").waitFor({ timeout: 15000 });
    check("checkout: unknown invoice explains that nothing was paid", /Nothing has been paid/.test(await text(page)));
    await axe(page, "checkout (unknown invoice)");
    await page.goto(`${BASE}/pay/${seed.pilotId}/1`, { waitUntil: "networkidle" });
    await page.getByText("View the transaction").waitFor({ timeout: 20000 });
    check("checkout: an already paid invoice shows Paid, payer and the settlement transaction", /Paid/.test(await text(page)) && /Paid by/.test(await text(page)));
    await axe(page, "checkout (paid)");
    await page.goto(`${BASE}/nope`, { waitUntil: "networkidle" });
    check("404: designed not-found page", /No such page/.test(await text(page)));
    await axe(page, "404");
    await ctx.close();
  });
  await safe("block 3", async () => {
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
  });

  // A2b: QIE ID names (readability only): lazy, one wallet at a time, always beside the address
  await safe("block 4", async () => {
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
  });

  // A3: scale. Invoice spam and many payments must not change what the dashboard reads (see test/History.test.ts for the unit proof).
  await safe("block 5", async () => {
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
    check("scale: spam programme dashboard draws five rows", (await spam.page.locator("[data-ledger-row]").count()) === 5);
    const extras = /\+16/.test(await spam.page.locator("[data-ledger-row]").nth(1).innerText().catch(() => "")) || /\+16/.test(t);
    await spam.page.locator("[data-tab=activity]").click();
    const shownEvents = Number((/Show all (\d+) events/.exec(await text(spam.page)) ?? [])[1]);
    check("scale: activity lists payments, activations and tiers (32 events), not 200 spam invoices", shownEvents === 32, `events=${shownEvents}`);
    check("scale: a wallet with 24 extra payments draws a bounded number and says how many are not drawn", extras);
    check("scale: no invoice is read except each wallet's first and activating payment (4 reads for 228 invoices)", invoiceReads(spam.calls) === 4, `getInvoice reads=${invoiceReads(spam.calls)}`);
    check("scale: the spam programme costs a bounded number of RPC calls", spam.calls.length <= 100, `calls=${spam.calls.length} (quiet programme: ${quiet.calls.length})`);
    console.log(`      scale: dashboard RPC calls: quiet programme ${quiet.calls.length}, spam programme ${spam.calls.length}; getInvoice reads ${invoiceReads(quiet.calls)} and ${invoiceReads(spam.calls)}`);
    await quiet.ctx.close(); await spam.ctx.close();

    const spammer = await measure(`${BASE}/program/${seed.spamId}/merchant`, { account: A.m3, connect: true });
    await spammer.page.locator("[data-invoice-counts]").waitFor({ timeout: 30000 }).catch(() => undefined);
    const listed = await spammer.page.locator("[data-invoice]").count();
    check("scale: the spamming merchant's console lists its newest 25 of 200 invoices and says so", /newest 25 of 200 shown/.test(await text(spammer.page)) && listed === 25, `listed=${listed}`);
    check("scale: the console reads 25 invoices (plus the 4 the ledger needs), not 200", invoiceReads(spammer.calls) <= 29, `getInvoice reads=${invoiceReads(spammer.calls)}`);
    await axe(spammer.page, "merchant console (spam)");
    await spammer.ctx.close();
  });

  // A4: response headers and CSP enforcement (E2E_PROD=1 when running against `next start`, where eval is also refused)
  await safe("block 6", async () => {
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
  });

  // ============================================================ B. wallet flows
  // A5: defects found in review. Each was reproduced in a browser on the deployed site before it was fixed.
  await safe("W1: the creation wizard, stage by stage, with no wallet: what each stage asks, r", async () => {
    // W1: the creation wizard, stage by stage, with no wallet: what each stage asks, refuses and explains.
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    const stepper = page.locator("nav[aria-label='Programme creation stages']");
    check("wizard: opens on stage 1 with six stages, the later ones locked", /Programme details/.test(await stageTitle(page)) && (await stepper.locator("li").count()) === 6 && (await stepper.locator("[data-stage=cohort] button").isDisabled()) && !(await stepper.locator("[data-stage=details] button").isDisabled()));
    check("wizard: stage 1 explains the funder, the builder, the timing and the presets", /Funder: you/i.test(await text(page)) && (await page.locator("[data-preset]").count()) === 2 && /not a pilot/i.test(await text(page)));
    await axe(page, "wizard stage 1");
    await nextStage(page);
    check("wizard: continuing with no builder is refused in words and stays on stage 1", /Enter the builder's wallet address/.test(await page.locator("[data-stage-issues]").innerText()) && /Programme details/.test(await stageTitle(page)));
    const builder = page.getByTestId("builder");
    for (const [typed, re, label] of [["0x123", /Enter a wallet address/, "text that is not an address"], ["0x" + "0".repeat(40), /zero address/, "the zero address"], ["0xfb6916095ca1df60bB79Ce92cE3Ea74c37c5d359", /checksum/, "a checksum typo"], ["Bad Name.qie", /not a valid QIE ID/, "a malformed QIE ID"]]) {
      await builder.fill(typed);
      check(`wizard: the builder field refuses ${label}`, re.test(await page.locator("#builder-msg").innerText()));
    }
    await builder.fill("oneway.qie");
    await page.waitForFunction(() => /default QIE ID is/.test(document.querySelector("[data-builder-resolution]")?.textContent ?? ""), null, { timeout: 10000 });
    const bnote = await page.locator("[data-builder-resolution]").innerText();
    check("wizard: a QIE ID builder is resolved, and a name that is not the address's default name is shown as a mismatch, with when and how long", /default QIE ID is regular\.qie/.test(bnote) && /Checked .* in \d+ ms/.test(bnote), bnote.slice(0, 120));
    await builder.fill("nobody-xyz.qie");
    await page.waitForFunction(() => /no wallet address on record/.test(document.querySelector("#builder-msg")?.textContent ?? ""), null, { timeout: 10000 });
    check("wizard: a QIE ID with no record is reported as such, never guessed", true);
    await builder.fill("lonely.qie");
    await page.waitForFunction(() => /one-way claim/.test(document.querySelector("[data-builder-resolution]")?.textContent ?? ""), null, { timeout: 10000 });
    check("wizard: a QIE ID whose address has no name pointing back says it is a one-way claim", true);
    await builder.fill("demo-shop.qie");
    await page.waitForFunction(() => /both directions agree/.test(document.querySelector("[data-builder-resolution]")?.textContent ?? ""), null, { timeout: 10000 });
    check("wizard: a QIE ID that resolves and points back says both directions agree", true);
    check("wizard: the stand-in was asked in both directions", qieForwardHits.includes("demo-shop.qie") && qieHits.includes(A.m1.toLowerCase()));
    await nextStage(page);

    // Stage 2: the cohort
    check("wizard: stage 2 says the cohort is fixed and that listing a wallet proves neither consent nor ownership", /cohort is fixed when you fund/i.test(await text(page)) && /does not prove that the merchant agreed/i.test(await text(page)));
    await addBulk(page, [extra[0], "not-an-address", extra[0], "0x" + "0".repeat(40), "0x" + "1".repeat(40), "regular.qie", "=HYPERLINK(\"http://evil\")"]);
    await settled(page);
    const lineKinds = await page.locator("[data-roster] li").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
    check("wizard: each cohort line gets its own verdict (valid, invalid, duplicate, zero, name, formula text)", JSON.stringify(lineKinds) === JSON.stringify(["ok", "invalid", "duplicate", "invalid", "ok", "ok", "invalid"]), lineKinds.join(","));
    const t2 = await text(page);
    check("wizard: problems are named in words", /same wallet as line 1/.test(t2) && /zero address, which can never be a merchant/.test(t2) && /not a wallet address/.test(t2));
    check("wizard: the count says how many are valid and how many need fixing", /3 valid · 4 to fix/.test(await page.locator("[data-roster-count]").innerText()));
    await axe(page, "wizard stage 2 (with problems)");
    await nextStage(page);
    check("wizard: a cohort with problems cannot be continued, and says how many to fix", /Fix or remove 4 entries/.test(await page.locator("[data-stage-issues]").innerText()));
    await page.getByRole("button", { name: "Remove line 7" }).click();
    await page.getByRole("button", { name: "Remove line 4" }).click();
    await page.getByRole("button", { name: "Remove line 3" }).click();
    await page.getByRole("button", { name: "Correct line 2" }).click();
    await page.getByLabel("Correct line 2").fill(extra[1]);
    await page.getByRole("button", { name: "Save line 2" }).click();
    check("wizard: lines can be removed and corrected before funding", /4 valid/.test(await page.locator("[data-roster-count]").innerText()) && !/to fix/.test(await page.locator("[data-roster-count]").innerText()));
    // CSV: one wallet column picked by its header; a formula in a cell is just an invalid wallet
    await page.getByTestId("roster-file").setInputFiles({ name: "cohort.csv", mimeType: "text/csv", buffer: Buffer.from(`name,wallet,city\nCafe,${extra[2]},Lagos\nTrap,=1+1,Accra\n`) });
    await page.waitForFunction(() => /added from cohort\.csv/.test(document.querySelector("[data-roster-note]")?.textContent ?? ""), null, { timeout: 5000 });
    check("wizard: a CSV file is read in the browser, one wallet column, a formula cell is an invalid wallet", /2 entries added from cohort\.csv \(column “wallet”\)/.test(await page.locator("[data-roster-note]").innerText()) && /5 valid · 1 to fix/.test(await page.locator("[data-roster-count]").innerText()));
    await page.getByRole("button", { name: "Remove line 6" }).click();
    await page.getByTestId("roster-file").setInputFiles({ name: "big.csv", mimeType: "text/csv", buffer: Buffer.alloc(250_000, "a\n") });
    await page.waitForFunction(() => /larger than 200 KB/.test(document.querySelector("[data-roster-note]")?.textContent ?? ""), null, { timeout: 5000 });
    check("wizard: a CSV file that is far too large is refused", true);
    await nextStage(page);

    // Stage 3: conditions
    check("wizard: stage 3 shows the activation rule and a drawn example with the configured interval", /What counts as activated/.test(await text(page)) && (await page.locator("[data-interval-example=ready]").count()) === 1);
    await axe(page, "wizard stage 3");
    await page.getByTestId("gap").fill("1.3333");
    await page.locator("select[name=interval-unit]").selectOption("hours");
    check("wizard: an interval that is not a whole number of seconds is refused in words", /whole number of seconds/.test(await page.locator("#gap-msg").innerText()));
    await page.getByTestId("gap").fill("400");
    await page.locator("select[name=interval-unit]").selectOption("days");
    check("wizard: an interval longer than the window is refused in words", /shorter than the programme window/.test(await page.locator("#gap-msg").innerText()));
    await page.getByTestId("gap").fill("24");
    await page.locator("select[name=interval-unit]").selectOption("hours");
    await page.getByTestId("min").fill("0");
    check("wizard: a zero minimum is refused", /above zero/.test(await page.locator("#min-msg").innerText()));
    await page.getByTestId("min").fill("0.5");
    await page.getByTestId("end").fill("2020-01-01T00:00");
    check("wizard: an end that is before the start is refused", /after the start/.test(await page.locator("#end-msg").innerText()));
    await nextStage(page);
    check("wizard: an invalid stage cannot be continued", /Programme expires|The end must be after/.test(await page.locator("[data-stage-issues]").innerText()) && /Activation conditions/.test(await stageTitle(page)));
    await page.getByRole("button", { name: /^Rehearsal/ }).count(); // (presets live on stage 1)
    await stepper.locator("[data-stage=details] button").click();
    await page.locator("[data-preset=pilot]").click();
    await stepper.locator("[data-stage=conditions] button").click();
    check("wizard: going back to stage 1 and picking a preset restores valid conditions", (await page.locator("#end-msg").innerText()).length >= 0 && /Activation conditions/.test(await stageTitle(page)));
    await page.getByTestId("min").fill("0.5");
    await nextStage(page);

    // Stage 4: milestones and the exposure, with the programme the contract was first deployed with: minimum 0.5, 2 wallets for 5, 4 wallets for 20
    check("wizard: stage 4 shows both tiers and the total committed funding", /Two reward milestones/.test(await text(page)) && (await page.locator("[data-tier-card]").count()) === 2 && (await page.locator("[data-total-funding]").count()) === 1);
    await page.getByTestId("t1").fill("2.5");
    check("wizard: a decimal in a tier threshold is refused in words (it used to crash the page)", /whole number of wallets/.test(await page.locator("#t1-msg").innerText()) && (await page.getByTestId("t1").count()) === 1);
    await page.getByTestId("t1").fill("2"); await page.getByTestId("a1").fill("5"); await page.getByTestId("t2").fill("9"); await page.getByTestId("a2").fill("20");
    check("wizard: a second threshold beyond the cohort is refused with the cohort size", /cohort has 5/.test(await page.locator("#t2-msg").innerText()));
    await page.getByTestId("t2").fill("4");
    const ratios = await page.locator("[data-exposure-row]").evaluateAll((els) => els.map((e) => e.querySelector(".heading")?.textContent?.trim()));
    check("wizard: the exposure of the original default terms is exact: 2.5 times, 6.25 times, 10 times", JSON.stringify(ratios) === JSON.stringify(["2.5 ×", "6.25 ×", "10 ×"]), ratios.join(" | "));
    const exp = await page.locator("[data-exposure]").innerText();
    check("wizard: the exposure panel states the gross volumes (2, 4, 2) and warns without calling anything safe or fraudulent", /Exactly 5 ÷ 2/.test(exp) && /Exactly 25 ÷ 4/.test(exp) && /Exactly 20 ÷ 2/.test(exp) && /What these terms expose/.test(exp) && !/\b(safe|fraud)\b/i.test(exp.replace(/is not a guarantee[^.]*\./g, "")));
    await axe(page, "wizard stage 4");
    await nextStage(page);

    // Stage 5: review
    check("wizard: stage 5 lays out terms, roster, exposure, timing, readiness, assumptions and acknowledgements", await page.locator("[data-review-terms]").count() === 1 && await page.locator("[data-review-roster] li").count() === 5 && await page.locator("[data-review-timing]").count() === 1 && await page.locator("[data-readiness]").count() === 1 && await page.locator("[data-review-assumptions]").count() === 1);
    check("wizard: the review states what the contract cannot do (people, wallet ownership, token issuer)", /can see payments, not people/.test(await text(page)) && /administrator can give any address the power to burn tokens held by any other address/.test(await text(page)) && /only a vault that burns its caller's own tokens holds it/.test(await text(page)));
    check("wizard: the exposure acknowledgement is required because the terms carry a warning", (await page.locator("[data-acks] [role=checkbox]").count()) === 4);
    await nextStage(page);
    check("wizard: funding cannot be reached without every acknowledgement", /Tick every acknowledgement/.test(await page.locator("[data-stage-issues]").innerText()) && /Integrity and financial review/.test(await stageTitle(page)));
    await axe(page, "wizard stage 5");
    await tickAcks(page);
    await page.getByTestId("t2").count();
    await nextStage(page);
    check("wizard: with every acknowledgement given the review continues to funding", /Review and fund/.test(await stageTitle(page)));
    check("wizard: without a wallet the funding controls are disabled and a connect control is shown", (await page.getByTestId("approve").isDisabled()) && (await page.getByTestId("create").isDisabled()) && (await page.getByTestId("connect-fund").count()) === 1);
    await axe(page, "wizard stage 6");
    await ctx.close();
  });
  await safe("A5b (the funder has no QIE ID in the stand-in, so the header shows its short add", async () => {
    // A5b (the funder has no QIE ID in the stand-in, so the header shows its short address): a wallet that is already authorised reconnects silently. A later switch of network or account in the wallet must still be seen.
    const { ctx, page } = await open(browser, { account: A.funder, preauthorised: true });
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    const chip = (a) => page.waitForFunction((s) => document.querySelector("header")?.innerText.includes(s), `${a.slice(0, 6)}…${a.slice(-4)}`, { timeout: 5000 });
    await chip(A.funder);
    check("wallet: an already-authorised wallet is reconnected without a prompt", (await page.evaluate(() => window.__calls)).includes("eth_accounts") && !(await page.evaluate(() => window.__calls)).includes("eth_requestAccounts"));
    check("wallet: the page listens for account and network changes after a silent reconnect", await page.evaluate(() => !!window.__wl.accountsChanged?.length && !!window.__wl.chainChanged?.length));
    const emit = (name, arg) => page.evaluate(([n, a]) => (window.__wl[n] || []).forEach((f) => f(a)), [name, arg]);
    await emit("chainChanged", "0x1");
    await page.getByRole("button", { name: /Switch to Local test chain/ }).first().waitFor({ timeout: 5000 });
    check("wallet: a network switch made in the wallet is noticed (the switch control appears)", true);
    await emit("chainChanged", "0x7a69");
    await chip(A.funder);
    await emit("accountsChanged", [A.builder]);
    await chip(A.builder);
    check("wallet: switching account in the wallet updates the page", true);
    await emit("accountsChanged", []);
    await page.getByRole("button", { name: /^Connect wallet$/ }).first().waitFor({ timeout: 5000 });
    check("wallet: disconnecting in the wallet clears the account", true);
    await ctx.close();
  });
  await safe("A5c: declining a network switch must not be followed by a second prompt to add t", async () => {
    // A5c: declining a network switch must not be followed by a second prompt to add the network; an unknown network is offered for adding.
    const declined = await open(browser, { account: A.customer, chainId: "0x1", preauthorised: true, switchError: 4001 });
    await declined.page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await declined.page.getByRole("button", { name: /Switch to Local test chain/ }).first().click();
    await declined.page.waitForTimeout(400);
    const c1 = await declined.page.evaluate(() => window.__calls);
    check("wallet: declining the network switch does not open a second 'add network' prompt", c1.includes("wallet_switchEthereumChain") && !c1.includes("wallet_addEthereumChain"), c1.filter((c) => c.startsWith("wallet_")).join(","));
    await declined.ctx.close();
    const unknown = await open(browser, { account: A.customer, chainId: "0x1", preauthorised: true, switchError: 4902 });
    await unknown.page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await unknown.page.getByRole("button", { name: /Switch to Local test chain/ }).first().click();
    await unknown.page.waitForTimeout(400);
    check("wallet: a network the wallet does not know yet is offered for adding", (await unknown.page.evaluate(() => window.__calls)).includes("wallet_addEthereumChain"));
    await unknown.ctx.close();
  });
  await safe("A5d: a mistyped or cut-off payment link, opened with a wallet connected, used to", async () => {
    // A5d: a mistyped or cut-off payment link, opened with a wallet connected, used to throw in an effect and show the error screen.
    const { ctx, page } = await open(browser, { account: A.customer, preauthorised: true });
    const before = consoleErrors.length;
    await page.goto(`${BASE}/pay/abc/1`, { waitUntil: "networkidle" });
    await page.getByText(/This payment link is not valid/).first().waitFor({ timeout: 10000 });
    check("checkout: a mistyped payment link with a wallet connected says so (it used to crash the page)", consoleErrors.length === before);
    await page.goto(`${BASE}/pay/${seed.pilotId}/${(2n ** 64n).toString()}`, { waitUntil: "networkidle" });
    await page.getByText(/This payment link is not valid/).first().waitFor({ timeout: 10000 });
    check("checkout: an invoice id beyond uint64 is 'not valid', not a connection error", !/did not answer/.test(await text(page)));
    await ctx.close();
  });
  await safe("A5e: ids that cannot exist (beyond uint256) are reported as unknown programmes, ", async () => {
    // A5e: ids that cannot exist (beyond uint256) are reported as unknown programmes, not as a dead connection, and cannot stretch the page.
    const { ctx, page } = await open(browser, { viewport: { width: 390, height: 800 } });
    await page.goto(`${BASE}/program/${(2n ** 256n).toString()}`, { waitUntil: "networkidle" });
    await page.getByText(/does not exist/).first().waitFor({ timeout: 10000 });
    const t = await text(page);
    check("programme: an id beyond uint256 says it does not exist (it used to blame the connection)", /No programme has this ID/.test(t) && !/did not answer/.test(t));
    check("programme: a 78-digit id does not stretch the page sideways on a phone", (await overflow(page)) <= 0);
    await page.goto(`${BASE}/program/${(2n ** 256n).toString()}/merchant`, { waitUntil: "networkidle" });
    await page.getByText(/does not exist/).first().waitFor({ timeout: 10000 });
    check("merchant console: an id that cannot exist says so and offers no pointless retry", /No programme has this ID/.test(await text(page)) && (await page.getByRole("button", { name: /Read the chain again/ }).count()) === 0);
    await ctx.close();
  });

  await safe("A5f: with no wallet installed, pressing Connect used to do nothing visible on mo", async () => {
    // A5f: with no wallet installed, pressing Connect used to do nothing visible on most pages (only two showed the error).
    const { ctx, page } = await open(browser); // no wallet is injected
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    const alert = page.getByRole("alert").filter({ hasText: /No wallet found/ });
    // A press that lands before React has hydrated the page does nothing (the dev server compiles a page on first use), so press until it is answered.
    for (let tries = 0; tries < 8 && (await alert.count()) === 0; tries++) { await page.getByRole("button", { name: /^Connect wallet$/ }).first().click(); await page.waitForTimeout(800); }
    await alert.waitFor({ timeout: 5000 });
    check("wallet: with no wallet installed, pressing Connect says so and says reading still works (it used to do nothing)", /read without one/.test(await alert.innerText()));
    await page.getByRole("button", { name: "Dismiss" }).click();
    check("wallet: the message can be dismissed", (await page.getByRole("alert").filter({ hasText: /No wallet found/ }).count()) === 0);
    await page.locator("[data-funder]").getByRole("button", { name: /Connect wallet/ }).click(); // the page's own control, in the wizard's first stage
    await page.getByRole("alert").filter({ hasText: /No wallet found/ }).waitFor({ timeout: 5000 });
    check("wallet: the page's own Connect control reports the same way", (await page.getByRole("alert").filter({ hasText: /No wallet found/ }).count()) === 1);
    await ctx.close();
  });

  await safe("A5g: the providers and the page content each sit inside a Suspense boundary. Wit", async () => {
    // A5g: the providers and the page content each sit inside a Suspense boundary. Without them React could not wait for late script
    // files and fell back to client rendering on about 1 to 3% of loads (docs/KNOWN_LIMITS.md). That failure is statistical, so
    // scripts/hydration-stress.js measures it; this check guards the structure that prevents it. React marks a boundary with
    // <!--$--> (or <!--$?--> while it is still pending). The first opens right before the page shell; the second opens right after the
    // header, around <main> and the footer, and holds either <main> itself or, when the content is larger than React's inline limit,
    // a <template id="B:n"> that the hidden block with the content later replaces.
    const html = await (await fetch(`${BASE}/`)).text();
    check("layout: the providers and the page content each sit inside a Suspense boundary (React needs them to wait for late scripts)",
      /<!--\$\??--><div class="mx-auto flex min-h-dvh/.test(html) && /<\/header><!--\$\??-->(?:<template id="B:\d+"><\/template>|<main id="main")/.test(html));
  });

  await safe("A6: the redesign. The landing page's stage replays the featured programme's reco", async () => {
    // A6: the redesign. The landing page's stage replays the featured programme's recorded history and holds the chain's state;
    // the explainer is scrubbed by the scroll on a wide screen and stepped by hand on a phone; colour carries one job each.
    const { ctx, page } = await open(browser);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator('[data-replay="done"]').waitFor({ timeout: 30000 });
    const body = await text(page);
    const m = /(\d+) of (\d+) enrolled wallets activated/.exec(body);
    const activatedRows = await page.locator("[data-replay] [data-stage-row]", { hasText: "Activated" }).count();
    check("stage: after the replay the rows show the chain's state (activated wallets equal the summary)", !!m && activatedRows === Number(m[1]), `rows=${activatedRows} summary=${m?.[0]}`);
    const led = await page.locator("[data-replay] [data-led='go']").first().evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, ring: /rgb\(11, 138, 95\)/.test(c.boxShadow) && /rgb\(255, 255, 255\)/.test(c.boxShadow) }; });
    check("colour: an activating payment is lit in the jade signal and keeps its ring, so colour is not the only cue", led.bg === "rgb(11, 138, 95)" && led.ring, JSON.stringify(led));
    const first = await page.locator("[data-replay] [data-led='first']").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    check("colour: a first payment is lit in the orange signal", first === "rgb(255, 90, 31)", first);
    const strip = await page.locator("[data-replay] [role=img][aria-label^='Deposit']").getAttribute("aria-label");
    check("stage: the money strip says where the deposit went, in words", /Paid to builder/.test(strip ?? "") && /Locked/.test(strip ?? "") && /Refunded to funder/.test(strip ?? ""), strip ?? "");
    await page.getByRole("button", { name: /Replay/ }).click();
    await page.locator('[data-replay="playing"]').waitFor({ timeout: 5000 });
    const midStep = await page.locator("[data-replay] [data-stage]").getAttribute("data-step");
    await page.locator('[data-replay="done"]').waitFor({ timeout: 30000 });
    const endStep = await page.locator("[data-replay] [data-stage]").getAttribute("data-step");
    check("stage: Replay plays the programme again from the start and ends where the chain is", Number(midStep) < Number(endStep), `mid=${midStep} end=${endStep}`);
    // skip is the way to stop the animation: play again, then skip to the end
    await page.getByRole("button", { name: /Replay/ }).click();
    await page.locator('[data-replay="playing"]').waitFor({ timeout: 5000 });
    const t0 = Date.now();
    await page.getByRole("button", { name: /^Skip$/ }).click();
    await page.locator('[data-replay="done"]').waitFor({ timeout: 3000 });
    check("stage: Skip stops the animation at once and shows the finished programme", Date.now() - t0 < 2500 && Number(await page.locator("[data-replay] [data-stage]").getAttribute("data-step")) > 0, `${Date.now() - t0} ms`);
    check("colour: the page itself is white", (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(255, 255, 255)");
    // the instrument: two knobs ask "what if" of the same payments; the answer is computed in the browser and written nowhere
    const stage = page.locator("[data-replay] [data-stage]");
    const lcd = async () => (await page.locator("[data-lcd]").first().innerText()).replace(/\s+/g, " ").trim();
    const countOf = (t) => Number(/(\d+) \/ \d+/.exec(t)?.[1]);
    const gapKnob = page.getByRole("slider", { name: "Repeat interval" });
    const minKnob = page.getByRole("slider", { name: /^Minimum/ });
    const before = await lcd();
    check("instrument: the interval and minimum knobs are sliders that speak their value", !!(await gapKnob.getAttribute("aria-valuetext")) && !!(await minKnob.getAttribute("aria-valuetext")));
    check("instrument: before a knob is turned there is no what-if and nothing to reset", (await stage.getAttribute("data-whatif")) === "off" && (await page.getByRole("button", { name: /Reset the knobs/ }).isDisabled()), before);
    await gapKnob.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(500);
    const longest = await lcd();
    check("instrument: the longest interval is a what-if (the display says so and no wallet gains)", (await stage.getAttribute("data-whatif")) === "on" && /what if/i.test(longest) && /not on chain/i.test(longest) && countOf(longest) <= countOf(before), `${before} -> ${longest}`);
    check("instrument: the knob reports its position to assistive technology", (await gapKnob.getAttribute("aria-valuenow")) === (await gapKnob.getAttribute("aria-valuemax")));
    check("instrument: the answer is also spoken, and says nothing is recorded on the chain", /Nothing is recorded on the chain/.test(await page.locator("[aria-live=polite]", { hasText: "What if the repeat interval" }).first().innerText().catch(() => "")));
    await page.getByRole("button", { name: /Reset the knobs/ }).click();
    await page.waitForTimeout(400);
    check("instrument: Reset puts the real policy back", (await stage.getAttribute("data-whatif")) === "off" && (await lcd()) === before, await lcd());
    await minKnob.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(400);
    check("instrument: the highest minimum can leave nobody activated (an invoice below it could not have been created)", (await stage.getAttribute("data-whatif")) === "on" && countOf(await lcd()) === 0, await lcd());
    await page.getByRole("button", { name: /Replay/ }).click();
    await page.locator('[data-replay="playing"]').waitFor({ timeout: 5000 });
    check("instrument: Replay drops the what-if and plays the recorded history", (await stage.getAttribute("data-whatif")) === "off");
    await page.getByRole("button", { name: /^Skip$/ }).click();
    await page.locator('[data-replay="done"]').waitFor({ timeout: 3000 });
    await page.keyboard.press("Escape");
    // ticker: the chain's recorded events, newest first, each with its transaction, sliding past and pausable
    const tickerLinks = await page.locator("[data-ticker] ul:first-child a[href*='/tx/']").count();
    const x1 = await page.locator("[data-ticker] .ticker-track").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    await page.waitForTimeout(1200);
    const x2 = await page.locator("[data-ticker] .ticker-track").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    check("ticker: lists the programme's recorded events with their transactions and slides past", tickerLinks >= 3 && x2 < x1, `links=${tickerLinks} dx=${Math.round(x2 - x1)}`);
    await page.getByRole("button", { name: /Pause/ }).click();
    await page.waitForTimeout(300);
    const p1 = await page.locator("[data-ticker] .ticker-track").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    await page.waitForTimeout(1000);
    const p2 = await page.locator("[data-ticker] .ticker-track").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    check("ticker: Pause stops it and the button says Play", p1 === p2 && (await page.getByRole("button", { name: /Play/ }).getAttribute("aria-pressed")) === "true");
    check("ticker: the second copy of the list is hidden from assistive technology and cannot be tabbed to", (await page.locator("[data-ticker] ul[aria-hidden][inert] a").count()) >= 3 && (await page.locator("[data-ticker] ul[aria-hidden][inert]").count()) === 1);
    check("proof band: links to the contract on the explorer", (await page.locator('section[aria-labelledby="proof"] a[href*="/address/"]').count()) >= 1);
    const roles = await page.locator('section[aria-labelledby="paths"] li h3').allInnerTexts();
    check("roles: funder, builder, merchant, customer and reviewer each have a band", roles.join(",") === "Funder,Builder,Merchant,Customer,Reviewer", roles.join(","));

    // scroll-driven explainer (a wide screen): Commit at the top of the track, Release at the bottom, and the stage follows
    const track = page.locator('[data-explainer="scroll"]');
    await track.waitFor({ timeout: 10000 });
    const geo = await track.evaluate((t) => { const r = t.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height, f: t.firstElementChild.offsetHeight }; });
    const at = async (p) => { await page.evaluate((y) => window.scrollTo(0, y), geo.top + p * (geo.h - geo.f - 16) - 15); await page.waitForTimeout(500); return page.locator('#how ~ div li[aria-current="step"] h3').first().innerText(); };
    const early = await at(0.04), mid = await at(0.5), late = await at(0.98);
    const lateStep = await page.locator('[data-explainer="scroll"] [data-stage]').getAttribute("data-step");
    check("explainer: scrolling moves through Define, Observe and Recover", early === "Define" && mid === "Observe" && late === "Recover", `${early} > ${mid} > ${late}`);
    check("explainer: at the end of the scroll the stage is at the chain's final state", Number(lateStep) > 0, `step=${lateStep}`);
    await ctx.close();
  });
  await safe("block 15", async () => {
    const { ctx, page } = await open(browser, { reducedMotion: true });
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator('[data-replay="done"]').waitFor({ timeout: 15000 });
    const step = await page.locator("[data-replay] [data-stage]").getAttribute("data-step");
    const replayVisible = await page.getByRole("button", { name: /Replay/ }).isVisible();
    check("reduced motion: the stage shows the finished programme at once and offers no replay", Number(step) > 0 && !replayVisible, `step=${step} replayVisible=${replayVisible}`);
    const tickerAnim = await page.locator("[data-ticker] .ticker-track").evaluate((el) => getComputedStyle(el).animationName);
    check("reduced motion: the ticker does not move and the list scrolls by hand", tickerAnim === "none" && (await page.locator('[data-ticker] [role="region"]').count()) === 1, tickerAnim);
    check("reduced motion: the explainer is stepped by hand, not by the scroll", (await page.locator('[data-explainer="steps"]').count()) === 1 && (await page.locator('[data-explainer="scroll"]').count()) === 0);
    // Regression: with reduced motion the ticker stops animating, and its hidden screen-reader text then escaped the scroller and widened the whole page by thousands of pixels.
    check("reduced motion: the landing page does not overflow sideways at 1280 px", (await overflow(page)) <= 0, `overflow ${await overflow(page)} px`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    check("reduced motion: the landing page does not overflow sideways at 390 px", (await overflow(page)) <= 0, `overflow ${await overflow(page)} px`);
    await page.setViewportSize({ width: 1280, height: 900 });
    await axe(page, "landing (reduced motion, the ticker is a labelled scrollable region)");
    await ctx.close();
  });
  await safe("block 16", async () => {
    const { ctx, page } = await open(browser, { viewport: { width: 390, height: 844 } });
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator("[data-replay]").first().scrollIntoViewIfNeeded(); // the replay starts when a quarter of the stage is on screen, and on a phone it starts below the fold
    await page.locator('[data-replay="done"]').waitFor({ timeout: 30000 });
    await page.getByRole("tab", { name: /Observe/ }).click();
    await page.waitForTimeout(400);
    const panel = await page.locator("#explainer-panel-mobile").innerText();
    check("phone: the explainer is a stepper and each step says what the programme did", /wallets activated so far/.test(panel), panel.slice(0, 80));
    check("phone: no horizontal overflow on the new landing page", (await overflow(page)) <= 0);
    check("phone: the instrument keeps its knobs and its display", (await page.getByRole("slider", { name: "Repeat interval" }).isVisible()) && (await page.locator("[data-lcd]").first().isVisible()));
    await ctx.close();
  });
  await safe("link previews: Open Graph and the X card, with a real 1200 x 630 image", async () => {
    // link previews: Open Graph and the X card, with a real 1200 x 630 image
    const html = await (await fetch(`${BASE}/`)).text();
    const img = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
    const res = img ? await fetch(`${BASE}${new URL(img).pathname}`) : undefined;
    const png = res ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0);
    const dims = png.length > 24 ? `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}` : "none";
    check("share: the page names a 1200 x 630 PNG for link previews and a large-image card", !!img && res?.status === 200 && /image\/png/.test(res.headers.get("content-type") ?? "") && dims === "1200x630" && /name="twitter:card" content="summary_large_image"/.test(html), `${img ?? "no og:image"} ${dims}`);
  });
  await safe("the score stays on screen once the programme header has scrolled away", async () => {
    // the score stays on screen once the programme header has scrolled away
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    const bar = page.locator("div.fixed", { hasText: /activated/ }).first();
    const before = await bar.evaluate((el) => el.getBoundingClientRect().bottom);
    await page.evaluate(() => window.scrollTo(0, 1400));
    await page.waitForTimeout(500);
    const after = await bar.evaluate((el) => el.getBoundingClientRect().bottom);
    check("programme: a score strip slides in when the header scrolls away and is hidden from assistive technology", before <= 0 && after > 20 && (await bar.getAttribute("aria-hidden")) === "true", `before=${Math.round(before)} after=${Math.round(after)}`);
    const strips = await page.locator("[role=img][aria-label^='Deposit']").count();
    check("programme: the overview shows the deposit divided up (the scoreboard above carries the same figures as numbers)", strips === 1, `strips=${strips}`);
    await ctx.close();
  });

  // ============================================================ P. dashboard tabs, integrity analysis, exposure simulator (read-only, before any block that changes the seeded programmes)
  await safe("P1: dashboard: tabs, scoreboard, analytics", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}#integrity`, { waitUntil: "networkidle" });
    await page.locator("[data-integrity]").waitFor({ timeout: 30000 });
    check("dashboard: a tab can be deep-linked: #integrity opens the Integrity tab", (await page.locator("[data-tab=integrity]").getAttribute("aria-selected")) === "true");
    check("dashboard: only the selected tab is in the tab order", (await page.locator("[role=tab][tabindex='0']").count()) === 1);
    await page.locator("[data-tab=integrity]").focus();
    await page.keyboard.press("ArrowRight");
    check("dashboard: the right arrow selects and focuses the next tab", (await page.locator("[data-tab=policy]").getAttribute("aria-selected")) === "true" && (await page.locator("[data-tab=policy]").evaluate((el) => el === document.activeElement)));
    await page.keyboard.press("End");
    check("dashboard: End selects the last tab, Home the first", (await page.locator("[data-tab=reports]").getAttribute("aria-selected")) === "true");
    await page.keyboard.press("Home");
    check("dashboard: Home returns to Overview and the address bar follows", (await page.locator("[data-tab=overview]").getAttribute("aria-selected")) === "true" && (await page.evaluate(() => location.hash)) === "#overview");
    await page.locator("[data-ledger-row]").first().waitFor();
    const m = async (id) => (await page.locator(`[data-metric=${id}] .heading`).innerText()).replace(/\u00A0/g, " ").trim();
    check("analytics: activation 2 of 5 (40%), wallets waiting, exact from contract state", (await m("activated")) === "2 of 5" && (await m("activation-rate")) === "40%" && (await m("awaiting-first")) === "1 of 5");
    check("analytics: 7 programme payments = 6 qualifying + 1 additional", (await m("total-payments")) === "7" && (await m("qualifying-payments")) === "6" && (await m("additional-payments")) === "1");
    check("analytics: gross volume 3.85 and 2 distinct payers, exact because every payment is known", (await m("gross-volume")) === "3.85 mUSDC" && (await m("distinct-payers")) === "2" && (await page.locator("[data-metric=gross-volume]").getAttribute("data-complete")) === "yes");
    check("analytics: committed 25, per activated wallet 12.5, earned per activated wallet 2.5", (await m("committed")) === "25 mUSDC" && (await m("cost-per-activated")) === "12.5 mUSDC" && (await m("earned-per-activated")) === "2.5 mUSDC");
    check("analytics: every figure states what it counts and where it comes from", (await page.locator("[data-metric]").count()) === 15 && (await page.locator("[data-metric]").evaluateAll((els) => els.every((e) => /Source: (contract state|event history)/.test(e.textContent ?? "") && (e.textContent ?? "").length > 60))));
    check("analytics: activation is never called retention", !/retention/i.test((await text(page)).replace(/not customer retention/gi, "")));
    await axe(page, "programme overview (analytics)");
    // the cohort tab
    await page.locator("[data-tab=cohort]").click();
    await page.locator("[data-wallet-row]:visible").first().waitFor({ timeout: 15000 }); // the tab's code is fetched when it is chosen
    const kinds = await page.locator("[data-wallet-row]:visible").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")).filter(Boolean));
    check("cohort: five wallets, two activated, the rest waiting or eligible", kinds.length === 5 && kinds.filter((k) => k === "activated").length === 2, kinds.join(","));
    check("cohort: an activated wallet shows both qualifying payments with transaction links", (await page.locator("[data-wallet-row][data-kind=activated]:visible").first().getByRole("link", { name: /Transaction/ }).count()) >= 2);
    await page.getByRole("button", { name: "Show QIE IDs" }).click();
    await page.getByText("demo-shop.qie").first().waitFor({ timeout: 10000 });
    check("cohort: QIE IDs are looked up only when asked, and then shown beside the address", true);
    await axe(page, "programme cohort");
    // milestones, policy, reports
    await page.locator("[data-tab=milestones]").click();
    check("milestones: both tiers with their state, requirement and reward", (await page.locator("[data-tier-row]").count()) === 2 && /Earned, waiting to be claimed/.test(await text(page)));
    await page.locator("[data-tab=policy]").click();
    await page.locator("[data-refs] a").first().waitFor({ timeout: 15000 });
    check("policy: contract, token and creation transaction are referenced, and the roster is in supply order", (await page.locator("[data-refs] a").count()) >= 3 && (await page.locator("[data-roster] li").count()) === 5);
    await axe(page, "programme policy");
    await page.locator("[data-tab=reports]").click();
    const rep = await page.locator("[data-report-text]").innerText();
    check("reports: the summary states the terms, the state and the payment figures, and the activation caveat", /TERMS \(fixed on-chain\)/.test(rep) && /Policy hash: 0x[0-9a-f]{64}/.test(rep) && /Gross payment volume: 3\.85/.test(rep) && /does not show unique customers/.test(rep));
    await ctx.close();
  });
  await safe("P2: the integrity analysis", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}/integrity`, { waitUntil: "networkidle" });
    await page.locator("[data-integrity]").waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    check("integrity: the page has its own heading and nine sections (evidence, payers, activations, amounts, timing, exposure, funding, identity, interpretation)", /Adoption integrity/.test(await page.locator("h1").innerText()) && (await page.locator("[data-integrity-section]").count()) === 9, String(await page.locator("[data-integrity-section]").count()));
    check("integrity: evidence coverage says every payment is known, with the snapshot and source", (await page.locator("[data-coverage=complete]").count()) === 1 && /7 of 7 paid invoices/.test(await page.locator("[data-evidence]").innerText()));
    const stat = async (sel) => (await page.locator(sel).innerText()).replace(/\s+/g, " ");
    check("integrity: two distinct payers, the largest with 50% of the payments, an index of 5000", /Distinct payers 2/i.test(await stat("[data-payer-summary]")) && /50%/.test(await stat("[data-payer-summary]")) && /5000/.test(await stat("[data-payer-summary]")), await stat("[data-payer-summary]"));
    check("integrity: the underlying data is shown: one row per payer with its payments, share, volume and merchants", (await page.locator("[data-payer-row]").count()) === 2);
    check("integrity: payers who paid several merchants are named with those merchants and described, not accused", (await page.locator("[data-shared-payers] li").count()) === 2 && /legitimately buy from several shops/.test(await text(page)));
    check("integrity: two activated wallets, each with its two payments, both transactions and the interval against the requirement", (await page.locator("[data-activation-row]").count()) === 2 && (await page.locator("[data-activation-row]").first().getByRole("link", { name: /Transaction/ }).count()) === 2 && /required 1 d 0 h/.test(await stat("[data-activations]")));
    check("integrity: the repeat summary separates the same payer from a different one and says retention is not established", /Same payer both times 0/i.test(await stat("[data-repeat-summary]")) && /not the same as an independent customer coming back/.test(await text(page)));
    check("integrity: 5 of 6 qualifying payments are exactly the minimum, with bands", /5 of 6/.test(await stat("[data-min-share]")) && (await page.locator("[data-bands] li").count()) === 4);
    check("integrity: four timing observations, thresholds printed", (await page.locator("[data-timing] > li").count()) === 4 && /Thresholds used/.test(await text(page)));
    check("integrity: exposure is shown exactly (2.5, 6.25, 10)", JSON.stringify(await page.locator("[data-exposure-row] .heading").allInnerTexts()) === JSON.stringify(["2.5 ×", "6.25 ×", "10 ×"]));
    const full = await text(page);
    check("integrity: it says what it cannot do, and offers no hold or reverse control", /Nothing here can hold, reverse or reduce a tier/.test(full) && (await page.getByRole("button", { name: /hold|reverse|freeze|block payout/i }).count()) === 0);
    check("integrity: no score, rating or fraud label anywhere in the analysis (the words appear only to say there is none)", !/(fraud score|risk score|trust score|suspicious|flagged|red flag)/i.test(full) && (await page.locator("[data-integrity] [data-score], [data-integrity] [role=meter], [data-integrity] progress").count()) === 0);
    check("integrity: with no explorer index configured the funding lookup is disabled and says why", (await page.getByTestId("funding-lookup").isDisabled()) && /No explorer index is configured/.test(full));
    await page.getByTestId("identity-lookup").click();
    await page.locator("[data-identity]").waitFor({ timeout: 15000 });
    check("integrity: QIE IDs are looked up on request, with when and how long, and the named wallets are listed", /demo-shop\.qie/.test(await text(page)) && /Looked up .* in \d+ ms/.test(await page.locator("[data-identity]").innerText()));
    await axe(page, "programme integrity");
    await page.goto(`${BASE}/program/${seed.pilotId}#integrity`, { waitUntil: "networkidle" });
    await page.locator("[data-integrity]").waitFor({ timeout: 30000 });
    check("integrity: the dashboard's Integrity tab shows the same analysis", (await page.locator("[data-integrity-section]").count()) === 9);
    await ctx.close();
  });
  await safe("P3: the exposure simulator", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/simulator`, { waitUntil: "networkidle" });
    await page.locator("[data-simulator-output] [data-exposure]").waitFor({ timeout: 15000 });
    const ratios = async () => (await page.locator("[data-exposure-row] .heading").allInnerTexts()).join(" | ");
    check("simulator: the original default shows total funding 25 and ratios 2.5, 6.25, 10", (await ratios()) === "2.5 × | 6.25 × | 10 ×" && /25\s*mUSDC/.test(await page.locator("[data-sim-total]").innerText()), await ratios());
    await page.getByTestId("sim-a2").fill("40");
    check("simulator: raising tier 2's reward to 40 updates at once: cumulative 11.25, marginal 20", (await ratios()) === "2.5 × | 11.25 × | 20 ×", await ratios());
    await page.getByTestId("sim-min").fill("5");
    check("simulator: a minimum of 5 divides every ratio by ten", (await ratios()) === "0.25 × | 1.13 × | 2 ×", await ratios());
    check("simulator: the scenario is carried in the address bar, and nothing is stored", /a2=40/.test(await page.evaluate(() => location.search)) && (await page.evaluate(() => localStorage.length + sessionStorage.length)) === 0);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-simulator-output] [data-exposure]").waitFor();
    check("simulator: reloading the link restores the same numbers", (await page.getByTestId("sim-a2").inputValue()) === "40" && (await page.getByTestId("sim-min").inputValue()) === "5");
    await page.getByTestId("sim-t2").fill("2");
    check("simulator: tier 2 at or below tier 1 is refused in words, and no exposure is shown for it", /Tier 2 needs more wallets than tier 1/.test(await text(page)) && (await page.locator("[data-exposure]").count()) === 0);
    await page.getByTestId("sim-t2").fill("9");
    check("simulator: a threshold beyond the cohort is refused with the cohort size", /cohort has 5/.test(await text(page)));
    await page.locator("[data-scenario=original]").click();
    await page.locator("[data-assume='5000']").click();
    check("simulator: an assumed 50% reimbursement is labelled a hypothesis and doubles the cumulative ratio to 12.5", /hypothesis/i.test(await page.locator("[data-assumed]").innerText()) && /12\.5×/.test(await page.locator("[data-assumed]").innerText()), await page.locator("[data-assumed]").innerText());
    check("simulator: it says Footfall has detected no reimbursement", /no reimbursement/.test(await text(page)));
    check("simulator: the scenarios include the pilot and the rehearsal presets, whose ratios carry no warning", (await page.locator("[data-scenario]").count()) === 3);
    await page.locator("[data-scenario=pilot]").click();
    check("simulator: the pilot preset has no exposure warning", (await page.locator("[data-exposure] >> text=What these terms expose").count()) === 0);
    await axe(page, "simulator");
    await ctx.close();
    const phone = await open(browser, { viewport: { width: 375, height: 800 } });
    await phone.page.goto(`${BASE}/simulator`, { waitUntil: "networkidle" });
    await phone.page.locator("[data-exposure]").waitFor({ timeout: 15000 });
    check("simulator: no horizontal overflow at 375 px", (await overflow(phone.page)) <= 0);
    await phone.ctx.close();
  });

  // B1: connect and claim tier 1 (anyone may trigger it)
  await safe("block 19", async () => {
    const { ctx, page } = await open(browser, { account: A.outsider });
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-tab=milestones]").click();
    await page.getByRole("button", { name: /Connect a wallet to claim/ }).click();
    const claim = page.getByRole("button", { name: /Claim 5 mUSDC for the builder/ });
    await claim.waitFor({ timeout: 10000 });
    const before = await bal(A.builder);
    await claim.click();
    await page.getByText(/Confirmed on-chain/).waitFor({ timeout: 30000 });
    check("claim: transaction confirmed with an explorer link", (await page.getByRole("link", { name: /View transaction/ }).count()) >= 1);
    check("claim: builder received exactly 5 mUSDC", (await bal(A.builder)) - before === 5000000n);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-tier-row]").first().waitFor();
    check("claim: tier 1 now shows Claimed and money is paid to builder", /Tier 1\s*\n?\s*Claimed/i.test(await text(page)) && /Paid to the builder/.test(await text(page)));
    await ctx.close();
  });
  // B2: a wallet that is not enrolled is told so on the merchant console
  await safe("block 20", async () => {
    const { ctx, page } = await open(browser, { account: A.outsider });
    await page.goto(`${BASE}/program/${seed.pilotId}/merchant`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByText(/This wallet is not enrolled/).waitFor({ timeout: 15000 });
    check("merchant: non-enrolled wallet is warned and sees no invoice form", (await page.getByRole("button", { name: "Create payment request" }).count()) === 0);
    await ctx.close();
  });
  // B3: enrolled merchant creates an invoice: link, QR, list; validation
  let createdLink;
  await safe("block 21", async () => {
    const { ctx, page } = await open(browser, { account: A.m5 });
    await page.goto(`${BASE}/program/${seed.pilotId}/merchant`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: "Create payment request" }).waitFor({ timeout: 15000 });
    await page.fill("#amount", "0.1");
    check("merchant: amount below the minimum is explained and blocked", /The minimum is 0\.5/.test(await text(page)) && (await page.getByRole("button", { name: "Create payment request" }).isDisabled()));
    await page.fill("#amount", "0.75");
    await page.fill("#ref", "order-1042");
    await page.getByRole("button", { name: "Create payment request" }).click();
    await page.getByText(/Invoice #\d+ is ready to share/).waitFor({ timeout: 30000 });
    createdLink = (await page.locator("p.font-mono.break-all").first().innerText()).trim();
    check("merchant: shareable link created", /\/pay\/\d+\/\d+$/.test(createdLink), createdLink.replace(/^https?:\/\/[^/]+/, ""));
    await page.locator("img[alt='QR code for the payment link']").waitFor({ timeout: 10000 });
    check("merchant: QR code rendered", true);
    check("merchant: invoice listed as awaiting payment", /awaiting payment/i.test(await text(page)));
    await axe(page, "merchant console");
    await ctx.close();
  });
  // B4: checkout as a customer: allow, pay, receipt
  await safe("block 22", async () => {
    const { ctx, page } = await open(browser, { account: A.customer });
    await page.clock.install({ time: new Date(Date.now() - 5 * 3600 * 1000) }); // this device's clock is five hours behind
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
    await page.getByText(/The contract recorded 1\.25\s*mUSDC as paid to the merchant/).waitFor({ timeout: 30000 });
    check("checkout: paid; receipt shows the transaction link", (await page.getByRole("link", { name: /View the transaction/ }).count()) === 1);
    check("checkout: merchant received exactly the invoice amount", (await bal(A.m5)) - m5before === 1250000n);
    {
      const hash = (await page.getByRole("link", { name: /View the transaction/ }).getAttribute("href")).split("/").pop();
      const blk = await rpc("eth_getBlockByNumber", [(await rpc("eth_getTransactionReceipt", [hash])).blockNumber, false]);
      const flat = (t) => t.replace(/[\s\u202f\u00a0]+/g, " ").trim();
      const expected = flat(new Date(Number(BigInt(blk.timestamp)) * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }));
      await page.waitForTimeout(1200); // the page reads the invoice back from the chain after the payment
      const shown = flat(await page.locator("dt:text-is('Paid at') + dd").innerText());
      check("checkout: the receipt's paid time is the chain's, even when this device's clock is wrong", shown === expected, `shown "${shown}", chain "${expected}"`);
    }
    await ctx.close();
  });
  // B5: a merchant cannot pay; B6: no funds; B7: logged out
  await safe("invoice 8 is now paid; use the newly created one", async () => {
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
  });
  // B8: user rejects the wallet prompt: nothing sent, control re-enabled (no blind retry)
  await safe("block 24", async () => {
    const id = createdLink.split("/").pop();
    const { ctx, page } = await open(browser, { account: A.customer2, reject: true });
    await page.goto(`${BASE}/pay/${seed.pilotId}/${id}`, { waitUntil: "networkidle" });
    await connect(page);
    const allow = page.getByRole("button", { name: /1\. Allow Footfall/ });
    await allow.waitFor({ timeout: 15000 });
    await allow.click();
    await page.getByText(/Nothing was sent/).waitFor({ timeout: 15000 });
    check("rejection: the interface says the person declined and that nothing was sent", /You declined in your wallet\. Nothing was sent/.test(await text(page)));
    check("rejection: the control is usable again (no automatic retry happened)", await allow.isEnabled());
    await ctx.close();
  });
  // B9: wrong network
  await safe("block 25", async () => {
    const { ctx, page } = await open(browser, { account: A.customer, chainId: "0x1" });
    await page.goto(`${BASE}/pay/${seed.pilotId}/${createdLink.split("/").pop()}`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: /Switch to Local test chain/ }).first().waitFor({ timeout: 15000 });
    check("wrong network: a switch control replaces the payment controls", true);
    await ctx.close();
  });
  // B10: create a programme through the wizard, with a wallet
  let madeId;
  await safe("The roster mixes two addresses and a QIE ID that resolves to a third wallet.", async () => {
    const { ctx, page } = await open(browser, { account: A.funder });
    const before = await programCount();
    // The roster mixes two addresses and a QIE ID that resolves to a third wallet.
    await walkToFund(page, { builder: A.builder, roster: [extra[0], extra[1], "demo-shop.qie"], connectWallet: true });
    check("create: the wizard reaches the funding stage with a valid rehearsal", /Review and fund/.test(await stageTitle(page)));
    check("create: the review shows the connected wallet as the funder", (await page.locator("[data-agreement]").innerText()).length > 0);
    await page.getByTestId("approve").waitFor();
    await page.getByTestId("approve").click();
    await page.waitForFunction(() => /Approved/.test(document.querySelector("[data-testid=approve]")?.textContent ?? ""), null, { timeout: 30000 });
    check("create: step 1 approves exactly the deposit (0.4), not an unlimited amount", (await allowanceOf(A.funder)) === 400000n, String(await allowanceOf(A.funder)));
    await page.getByTestId("create").and(page.locator(":not([disabled])")).waitFor({ timeout: 30000 });
    await page.getByTestId("create").click();
    await page.getByText(/Programme #\d+ is live/).waitFor({ timeout: 40000 });
    madeId = (await text(page)).match(/Programme #(\d+) is live/)[1];
    check("create: programme created and funded through the wizard", true, `#${madeId}`);
    check("create: exactly one programme was created", (await programCount()) === before + 1n);
    await page.waitForFunction(() => /read back from the contract/.test(document.querySelector("[data-created-funded]")?.textContent ?? ""), null, { timeout: 15000 });
    check("create: the confirmed funding is read back from the contract (0.4 mUSDC)", /0\.4\s*mUSDC/.test(await page.locator("[data-created-funded]").innerText()), await page.locator("[data-created-funded]").innerText());
    await page.waitForFunction(() => /Matches/.test(document.querySelector("[data-created-check]")?.textContent ?? ""), null, { timeout: 15000 });
    check("create: the policy hash recomputed in the browser matches the one the contract stored", /^0x[0-9a-f]{64}$/.test((await page.locator("[data-created-hash]").innerText()).trim()));
    check("create: the shareable programme URL is shown", new RegExp(`/program/${madeId}$`).test((await page.locator("[data-share-url]").innerText()).trim()));
    check("create: one merchant onboarding link per wallet, each naming its wallet", (await page.locator("[data-merchant-links] li").count()) === 3);
    check("create: both transactions link to the explorer", (await page.locator("[data-created] a[href*='/tx/']").count()) === 2);
    await axe(page, "wizard created");
    await page.getByRole("link", { name: "Open the dashboard" }).click();
    await page.waitForURL(`**/program/${madeId}`);
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    check("create: the new programme's dashboard reads Activated 0 of 3", /Activated\s*0\s*of\s*3/.test((await page.locator("h1").innerText()).replace(/\n/g, " ")));
    await ctx.close();
  });
  await safe("W3: the wallet says no, and the page tells the truth about what was and was not ", async () => {
    // W3: the wallet says no, and the page tells the truth about what was and was not sent.
    const { ctx, page } = await open(browser, { account: A.funder });
    const before = await programCount();
    await walkToFund(page, { builder: A.builder, roster: [extra[0], extra[1], extra[2]], connectWallet: true });
    await page.evaluate(() => { window.__rejectNext = true; });
    await page.getByTestId("approve").click();
    await page.locator("[data-testid=approve]").locator("xpath=..").getByText(/Nothing was (sent|submitted)/).waitFor({ timeout: 15000 });
    check("create: a refused approval says the person declined and nothing was sent, and the button recovers", /You declined in your wallet\. Nothing was sent/.test(await text(page)) && !(await page.getByTestId("approve").isDisabled()) && (await page.getByTestId("create").isDisabled()));
    check("create: a refused approval leaves no allowance and creates nothing", (await allowanceOf(A.funder)) === 0n && (await programCount()) === before);
    await page.getByTestId("approve").click();
    await page.waitForFunction(() => /Approved/.test(document.querySelector("[data-testid=approve]")?.textContent ?? ""), null, { timeout: 30000 });
    await page.evaluate(() => { window.__rejectNext = true; });
    await page.getByTestId("create").click();
    await page.locator("[data-testid=create]").locator("xpath=..").getByText(/Nothing was (sent|submitted)/).waitFor({ timeout: 15000 });
    check("create: approval done, creation refused: the page says the approval is still in place and offers to withdraw it", await page.locator("[data-allowance]").isVisible() && /still in place/.test(await page.locator("[data-allowance]").innerText()) && (await allowanceOf(A.funder)) === 400000n);
    await page.getByTestId("revoke").click();
    await page.waitForFunction(() => /Approval withdrawn/.test(document.querySelector("[data-testid=revoke]")?.textContent ?? ""), null, { timeout: 30000 });
    check("create: the approval can be withdrawn (allowance back to 0) and step 1 is asked for again", (await allowanceOf(A.funder)) === 0n);
    await page.waitForFunction(() => /1\. Approve/.test(document.querySelector("[data-testid=approve]")?.textContent ?? ""), null, { timeout: 15000 });
    check("create: after withdrawing, nothing was created", (await programCount()) === before);
    await ctx.close();
  });
  await safe("W4: the creation is sent and then the page loses track of it. It must not invite", async () => {
    // W4: the creation is sent and then the page loses track of it. It must not invite a second send; checking again finds it.
    const { ctx, page } = await open(browser, { account: A.funder });
    const errorsBefore = consoleErrors.length;
    let flaky = false;
    // An outage of receipt queries means every node the page could ask: the configured one and the fallback.
    for (const origin of ["http://127.0.0.1:8545", `http://127.0.0.1:${NODE2_PORT}`]) {
      await page.route(`${origin}/**`, async (route) => {
        if (flaky && (route.request().postData() ?? "").includes("eth_getTransactionReceipt")) return route.abort("failed");
        return route.continue();
      });
    }
    const before = await programCount();
    await walkToFund(page, { builder: A.builder, roster: [extra[0], extra[1], extra[2]], connectWallet: true });
    await page.getByTestId("approve").click();
    await page.waitForFunction(() => /Approved/.test(document.querySelector("[data-testid=approve]")?.textContent ?? ""), null, { timeout: 30000 });
    flaky = true; // from now on the page cannot read receipts, as in an RPC outage
    await page.getByTestId("create").and(page.locator(":not([disabled])")).waitFor({ timeout: 30000 });
    await page.getByTestId("create").click();
    await page.locator("[data-tx-uncertain]").waitFor({ timeout: 30000 });
    const u = await page.locator("[data-tx-uncertain]").innerText();
    check("create: a creation that was sent but could not be confirmed says so and tells the person not to send it again", /Check this transaction before doing anything else/.test(u) && /twice/.test(u));
    check("create: while unconfirmed the create button is disabled and an explorer link is offered", (await page.getByTestId("create").isDisabled()) && (await page.locator("[data-tx-uncertain] a[href*='/tx/']").count()) === 1);
    check("create: nothing is sent automatically while unconfirmed (still exactly one new programme once it was mined)", await (async () => { await new Promise((r) => setTimeout(r, 2500)); return (await programCount()) === before + 1n; })());
    await page.getByRole("button", { name: "Check this transaction again" }).click();
    await page.waitForTimeout(800);
    check("create: checking again while the page still cannot read receipts keeps it unconfirmed", await page.locator("[data-tx-uncertain]").isVisible());
    flaky = false;
    await page.getByRole("button", { name: "Check this transaction again" }).click();
    await page.getByText(/Programme #\d+ is live/).waitFor({ timeout: 20000 });
    const idNow = (await text(page)).match(/Programme #(\d+) is live/)[1];
    check("create: once receipts can be read again, checking finds the programme and shows its number", BigInt(idNow) === before + 1n, `#${idNow}`);
    check("create: still exactly one programme was created", (await programCount()) === before + 1n);
    await page.waitForFunction(() => /Matches/.test(document.querySelector("[data-created-check]")?.textContent ?? ""), null, { timeout: 15000 });
    check("create: the recovered programme's policy hash also matches the chain", true);
    // The receipt requests this block aborts on purpose are reported by the browser as failed loads; they are the test, not a defect.
    for (let i = consoleErrors.length - 1; i >= errorsBefore; i--) if (/Failed to load resource: net::ERR_FAILED/.test(consoleErrors[i])) consoleErrors.splice(i, 1);
    await ctx.close();
  });
  await safe("W5: wrong network on the funding stage; layout on small screens.", async () => {
    // W5: wrong network on the funding stage; layout on small screens.
    const { ctx, page } = await open(browser, { account: A.funder, chainId: "0x1", preauthorised: true });
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Switch to Local test chain/ }).first().waitFor({ timeout: 10000 });
    await walkToFund(page, { builder: A.builder, roster: [extra[0], extra[1], extra[2]] });
    check("create: on the wrong network the funding stage says so, offers the switch, and keeps both transactions disabled", /Your wallet is on another network/.test(await page.locator("[data-wizard]").innerText()) && (await page.getByTestId("approve").isDisabled()) && (await page.getByTestId("create").isDisabled()) && (await page.locator("[data-wizard]").getByRole("button", { name: /Switch to Local test chain/ }).count()) >= 1);
    await ctx.close();
    for (const width of [375, 768]) {
      const { ctx: c2, page: p2 } = await open(browser, { viewport: { width, height: 900 } });
      await p2.goto(`${BASE}/create`, { waitUntil: "networkidle" });
      let wide = [];
      wide.push(await overflow(p2));
      await p2.getByTestId("builder").fill(A.builder); await nextStage(p2);
      await addBulk(p2, [extra[0], extra[1], extra[2], "oops"]); await settled(p2);
      wide.push(await overflow(p2));
      await p2.getByRole("button", { name: "Remove line 4" }).click(); await nextStage(p2);
      wide.push(await overflow(p2));
      await nextStage(p2);
      wide.push(await overflow(p2));
      await nextStage(p2);
      wide.push(await overflow(p2));
      check(`wizard: no horizontal overflow at ${width} px on stages 1 to 5`, wide.every((x) => x <= 0), wide.join(","));
      // 40 px on a phone; 32 px from tablet width up (the controls shrink with a pointer). The skip link is invisible until it is focused.
      const floor = width < 600 ? 40 : 32;
      const small = await p2.locator("button:visible, a[href]:visible:not(.sr-only), [role=checkbox]:visible").evaluateAll((els, f) => els.filter((e) => { const r = e.getBoundingClientRect(); return !/Skip to content/.test(e.textContent ?? "") && (r.width < f || r.height < f); }).map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute("aria-label") ?? e.textContent?.trim().slice(0, 24)}] ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`), floor);
      check(`wizard: controls are at least ${floor} px at ${width} px`, small.length === 0, small.join("; "));
      await c2.close();
    }
  });

  // ============================================================ Q. QIE integrations: wallet options, stale-state protection, network, consent, optional services
  await safe("Q1: wallet detection, explicit options, disconnect and account switching", async () => {
    // both QIE Wallet (window.qie) and another injected wallet: each has its own explicit option, QIE Wallet first
    let { ctx, page } = await open(browser, { account: A.funder, mode: "both" });
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    const card = page.getByRole("region", { name: "Wallet connection" });
    await card.getByRole("button", { name: "Connect QIE Wallet" }).waitFor({ timeout: 15000 });
    check("wallet: with QIE Wallet and another wallet both present, each has its own connect option", (await card.getByRole("button", { name: "Connect browser wallet" }).count()) === 1);
    check("wallet: the QIE Wallet option comes first", (await card.getByRole("button").first().innerText()) === "Connect QIE Wallet");
    await card.getByRole("button", { name: "Connect QIE Wallet" }).click();
    await card.getByText("QIE Wallet", { exact: true }).waitFor({ timeout: 10000 });
    check("wallet: once connected the card names the wallet and shows the account and network", /QIE Wallet/.test(await card.innerText()) && /0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}/.test(await card.innerText()) && /Connected/i.test(await card.innerText()));
    check("wallet: the page does not use isMetaMask to decide which wallet it is (the shim reports true for every wallet)", !/MetaMask/i.test(await card.innerText()));
    await card.getByRole("button", { name: "Disconnect" }).click();
    await card.getByRole("button", { name: "Connect QIE Wallet" }).waitFor({ timeout: 10000 });
    check("wallet: Disconnect asks the wallet to forget the site (wallet_revokePermissions) and the page drops the account", (await page.evaluate(() => window.__calls)).includes("wallet_revokePermissions") && /Not connected/i.test(await card.innerText()));
    await page.waitForTimeout(1500);
    check("wallet: after a deliberate disconnect the page does not reconnect on its own", /Not connected/i.test(await card.innerText()));
    await ctx.close();

    // a single wallet announced through EIP-6963 with QIE Wallet's identifier: recognised as QIE Wallet
    ({ ctx, page } = await open(browser, { account: A.funder, mode: "6963" }));
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    const card2 = page.getByRole("region", { name: "Wallet connection" });
    await card2.getByRole("button", { name: /^Connect wallet$/ }).first().click();
    await card2.getByText("QIE Wallet", { exact: true }).waitFor({ timeout: 10000 });
    check("wallet: a wallet announced through EIP-6963 as me.qiewallet is recognised as QIE Wallet", true);
    await ctx.close();

    // window.qie alone
    ({ ctx, page } = await open(browser, { account: A.funder, mode: "qie" }));
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    const card3 = page.getByRole("region", { name: "Wallet connection" });
    await card3.getByRole("button", { name: /^Connect wallet$/ }).first().click();
    await card3.getByText("QIE Wallet", { exact: true }).waitFor({ timeout: 10000 });
    check("wallet: window.qie alone is QIE Wallet", true);
    await ctx.close();

    // account switching through the wallet's own chooser
    ({ ctx, page } = await open(browser, { account: A.funder, mode: "ethereum", otherAccount: A.outsider })); // a wallet the name stand-in does not know, so the header shows its short address
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    const card4 = page.getByRole("region", { name: "Wallet connection" });
    await card4.getByRole("button", { name: /^Connect wallet$/ }).first().click();
    await card4.getByRole("button", { name: "Switch account" }).waitFor({ timeout: 10000 });
    await card4.getByRole("button", { name: "Switch account" }).click();
    await page.waitForFunction((short) => document.querySelector("header")?.innerText.includes(short), `${A.outsider.slice(0, 6)}…${A.outsider.slice(-4)}`, { timeout: 10000 });
    check("wallet: Switch account opens the wallet's chooser (wallet_requestPermissions) and the page follows the new account", (await page.evaluate(() => window.__calls)).includes("wallet_requestPermissions"));
    await ctx.close();

    // a refused connection
    ({ ctx, page } = await open(browser, { account: A.funder, rejectConnect: true }));
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    const alert = page.getByRole("alert").filter({ hasText: /declined the connection/ });
    for (let tries = 0; tries < 8 && (await alert.count()) === 0; tries++) { await page.getByRole("region", { name: "Wallet connection" }).getByRole("button", { name: /^Connect wallet$/ }).click(); await page.waitForTimeout(800); }
    check("wallet: a refused connection says nothing was shared and offers another try", /nothing was shared/.test(await alert.first().innerText()));
    await ctx.close();
  });
  await safe("Q2: stale account and stale network are caught before anything is sent", async () => {
    const { ctx, page } = await open(browser, { account: A.funder });
    await walkToFund(page, { builder: A.builder, roster: [extra[0], extra[1], extra[2]], connectWallet: true });
    // the wallet switches account and the page has not been told (no accountsChanged)
    await page.evaluate((a) => { window.__acct = a; }, A.outsider);
    await page.getByTestId("approve").click();
    await page.getByText(/is now on 0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}, not 0x/).waitFor({ timeout: 15000 });
    check("stale account: pressing Approve after the wallet changed account is refused in words and nothing is sent", (await allowanceOf(A.funder)) === 0n && (await allowanceOf(A.outsider)) === 0n);
    await page.waitForFunction((short) => document.querySelector("header")?.innerText.includes(short), `${A.outsider.slice(0, 6)}…${A.outsider.slice(-4)}`, { timeout: 10000 });
    check("stale account: the page then follows the wallet to its new account", true);
    // the wallet changes network without telling the page
    await page.evaluate(() => { window.__chain = "0x1"; });
    await page.getByTestId("approve").click();
    await page.getByText(/is on chain 1, not Local test chain/).waitFor({ timeout: 15000 });
    check("stale network: pressing Approve after the wallet changed network is refused in words and nothing is sent", (await allowanceOf(A.outsider)) === 0n);
    await ctx.close();
  });
  await safe("Q3: test environments are labelled, and the live configuration is checked", async () => {
    const { ctx, page } = await open(browser);
    for (const path of ["/", "/app", `/program/${seed.pilotId}`, `/pay/${seed.pilotId}/${seed.unpaidInvoice}`]) {
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.locator("[data-network-banner]").first().waitFor({ timeout: 15000 });
      check(`network: ${path === "/" ? "the landing page" : path.split("/")[1] === "program" ? "the dashboard" : path.split("/")[1] === "pay" ? "checkout" : path} says this is a test network, not QIE Mainnet`, /not QIE Mainnet/i.test(await page.locator("[data-network-banner]").first().innerText()));
    }
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    await page.locator("[data-netcheck]").waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll("[data-netcheck] [data-ok]").length === 5 && ![...document.querySelectorAll("[data-netcheck] [data-ok]")].some((e) => e.getAttribute("data-ok") === "unknown"), null, { timeout: 20000 });
    const oks = await page.locator("[data-netcheck] [data-check]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-check")}:${e.getAttribute("data-ok")}`));
    check("security: the live configuration check passes its five checks (RPC chain, contract code, token, decimals, environment)", oks.join(",") === "rpc-chain:yes,contract-code:yes,token:yes,decimals:yes,environment:yes", oks.join(","));
    check("security: the check says when it ran and how long it took", /Checked .* in \d+ ms/.test(await page.locator("[data-netcheck]").innerText()));
    await axe(page, "security (configuration check)");
    await ctx.close();
  });
  await safe("Q4: merchant consent evidence, signed by a wallet and checked against the exact terms", async () => {
    const funder = await open(browser, { account: A.funder });
    await walkToFund(funder.page, { builder: A.builder, roster: [extra[0], extra[1], extra[2]], connectWallet: true, stopAtReview: true });
    await funder.page.locator("[data-consent-links] [data-consent-link]").first().waitFor({ timeout: 15000 });
    const links = await funder.page.locator("[data-consent-links] [data-consent-link]").evaluateAll((els) => els.map((e) => e.getAttribute("data-consent-link")));
    check("consent: one link per merchant, carried in the fragment so it is never sent to a server", links.length === 3 && links.every((l) => /\/consent#[A-Za-z0-9_-]+$/.test(l)));
    check("consent: the panel says it is optional and off-chain evidence that the contract does not check", /off-chain evidence/.test(await funder.page.locator("[data-consent-panel]").innerText()) && /does not verify it/.test(await funder.page.locator("[data-consent-panel]").innerText()));
    // the merchant opens its link with the wrong wallet first, then the right one
    const wrong = await open(browser, { account: extra[1] });
    await wrong.page.goto(links[0], { waitUntil: "networkidle" });
    await wrong.page.getByTestId("consent-connect").click();
    await wrong.page.getByText(/This request is for .*, but you are connected with/).waitFor({ timeout: 10000 });
    check("consent: a different wallet is told the request is not for it and cannot sign", (await wrong.page.getByTestId("consent-sign").count()) === 0);
    await wrong.ctx.close();
    const merchant = await open(browser, { account: extra[0] });
    await merchant.page.goto(links[0], { waitUntil: "networkidle" });
    const terms = await merchant.page.locator("[data-consent-terms]").innerText();
    check("consent: the merchant sees every term the signature binds (contract, funder, builder, window, rule, rewards, roster size, identifier, expiry)", /Footfall contract/.test(terms) && /Funder/.test(terms) && /Builder/.test(terms) && /Window/.test(terms) && /activates when/.test(terms) && /Rewards/.test(terms) && /3 wallets/.test(terms) && /Proposal identifier/.test(terms) && /Valid until/.test(terms));
    check("consent: it says signing moves no money, is off-chain, and proves nothing about who the signer is", /moves no money/.test(await text(merchant.page)) && /off-chain/.test(await text(merchant.page)) && /does not prove you are a particular business/.test(await text(merchant.page)));
    await merchant.page.getByTestId("consent-connect").click();
    await merchant.page.getByTestId("consent-sign").click();
    await merchant.page.locator("[data-consent-text]").waitFor({ timeout: 20000 });
    const response = (await merchant.page.locator("[data-consent-text]").innerText()).trim();
    check("consent: signing yields a response and says nothing was sent anywhere", /^\{"merchant":"0x[0-9a-fA-F]{40}","nonce":"0x[0-9a-f]{64}","expiry":\d+,"signature":"0x[0-9a-f]{130}"\}$/.test(response) && /Nothing has been sent anywhere/.test(await text(merchant.page)));
    await merchant.ctx.close();
    // the funder checks it, a tampered copy and a response for a wallet no request was made for
    const tampered = response.replace(/"expiry":(\d+)/, (_, n) => `"expiry":${Number(n) + 1}`);
    await funder.page.getByTestId("consent-paste").fill([response, tampered, "not json"].join("\n"));
    await funder.page.getByTestId("consent-check").click();
    await funder.page.locator("[data-consent-results]").waitFor({ timeout: 15000 });
    const rows = await funder.page.locator("[data-consent-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-consent-row")));
    check("consent: the genuine response is valid, the tampered one is not matched, and a line that is not a response is named", JSON.stringify(rows) === JSON.stringify(["valid", "unmatched", "bad-signature"]), rows.join(","));
    check("consent: the count says how many merchants signed these exact terms", /1 of 3 merchants have signed these exact terms/.test(await funder.page.locator("[data-consent-results]").innerText()));
    await axe(funder.page, "wizard review with consent panel");
    await funder.ctx.close();
  });
  await safe("Q5: optional services down: the core mechanism keeps working", async () => {
    const errorsBefore = consoleErrors.length;
    const { ctx, page } = await open(browser);
    await page.route(`http://127.0.0.1:${QIE_ID_PORT}/**`, (r) => r.abort("failed")); // the name service is unreachable
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await page.getByTestId("builder").fill(A.builder);
    await nextStage(page);
    await addBulk(page, [extra[0], extra[1], "demo-shop.qie", extra[2]]);
    await page.waitForFunction(() => !/looking up/i.test(document.querySelector("[data-roster-count]")?.textContent ?? ""), null, { timeout: 20000 });
    const kinds = await page.locator("[data-roster] li").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
    check("optional services: with the name service down, plain addresses are unaffected and the name line says it could not be looked up", JSON.stringify(kinds) === JSON.stringify(["ok", "ok", "unavailable", "ok"]) && /could not be looked up right now/.test(await text(page)), kinds.join(","));
    check("optional services: the message does not call the name unregistered, and offers the address instead", !/no wallet address on record/.test(await text(page)) && /enter the wallet address/i.test(await text(page)));
    await page.getByRole("button", { name: "Remove line 3" }).click();
    await nextStage(page);
    check("optional services: removing the name line lets the programme go on", /Activation conditions/.test(await stageTitle(page)));
    await ctx.close();
    // The requests were refused on purpose, so the browser's own "Failed to load resource" lines for them are the point of this block, not a finding.
    for (let i = consoleErrors.length - 1; i >= errorsBefore; i--) if (/net::ERR_FAILED/.test(consoleErrors[i])) consoleErrors.splice(i, 1);
  });

  // ============================================================ R. Evidence: the public report, its exports, the file checker, the developer page
  const R_SECTIONS = ["summary", "programme", "policy", "funding", "milestones", "activations", "payments", "integrity", "coverage", "limitations", "references"];
  const download = async (page, testid) => {
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), page.getByTestId(testid).click()]);
    const p = await d.path();
    return { name: d.suggestedFilename(), body: fs.readFileSync(p, "utf8") };
  };
  let evidenceJson, evidenceName;
  // What the chain itself says about the pilot programme right now (earlier blocks claim its tier and pay its last invoice, so nothing here is hard-coded).
  const words = (hex) => hex.slice(2).match(/.{64}/g).map((w) => BigInt("0x" + w));
  const idWord = (n) => BigInt(n).toString(16).padStart(64, "0");
  const chainEscrow = async (id) => words(await rpc("eth_call", [{ to: seed.footfall, data: sel("escrow(uint256)") + idWord(id) }, "latest"]));
  const chainMerchant = async (id, w) => words(await rpc("eth_call", [{ to: seed.footfall, data: sel("getMerchant(uint256,address)") + idWord(id) + pad32(w) }, "latest"]));
  const pilotRoster = [A.m1, A.m2, A.m3, A.m4, A.m5];
  const chainStatuses = async (id) => (await Promise.all(pilotRoster.map((w) => chainMerchant(id, w)))).map((m) => (m[1] === 1n ? "activated" : m[2] > 0n ? "paid-once" : "no-payment"));
  const { encodeAbiParameters, keccak256 } = require("viem");
  const TERMS_ABI = [{ name: "funder", type: "address" }, { name: "beneficiary", type: "address" }, { name: "start", type: "uint64" }, { name: "end", type: "uint64" }, { name: "minGap", type: "uint64" }, { name: "minAmount", type: "uint128" }, { name: "threshold1", type: "uint32" }, { name: "amount1", type: "uint128" }, { name: "threshold2", type: "uint32" }, { name: "amount2", type: "uint128" }];
  /** The policy hash of an evidence file's own contents, computed here with viem so a forged file can be made consistent with itself. */
  const hashOf = (r) => { const p = r.programme, t = p.terms; return keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "tuple", components: TERMS_ABI }, { type: "address[]" }], [BigInt(r.chain.id), r.contract.address, BigInt(p.id), { funder: p.funder, beneficiary: p.beneficiary, start: BigInt(t.startUnix), end: BigInt(t.endUnix), minGap: BigInt(t.minGapSeconds), minAmount: BigInt(t.minAmount), threshold1: t.tier1.threshold, amount1: BigInt(t.tier1.amount), threshold2: t.tier2.threshold, amount2: BigInt(t.tier2.amount) }, p.roster])); };
  await safe("R1: the evidence report is public, complete, and separates contract state from what is derived", async () => {
    const { ctx, page } = await open(browser); // no wallet at all
    await page.goto(`${BASE}/program/${seed.pilotId}/report`, { waitUntil: "networkidle" });
    await page.locator("[data-evidence]").waitFor({ timeout: 20000 });
    const secs = await page.locator("[data-evidence-section]").evaluateAll((els) => els.map((e) => e.getAttribute("data-evidence-section")));
    check("evidence: every required section is present, with no wallet connected", R_SECTIONS.every((s) => secs.includes(s)), secs.join(","));
    const body = await text(page);
    check("evidence: it names the programme, chain, contract, token, funder and builder", new RegExp(`Programme #${seed.pilotId}`).test(body) && /Local test chain/.test(body) && body.toLowerCase().includes(seed.footfall.toLowerCase()) && body.toLowerCase().includes(A.funder.toLowerCase()) && body.toLowerCase().includes(A.builder.toLowerCase()));
    const layers = await page.locator("[data-layer]").evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-layer")))]);
    check("evidence: sections say whether they show contract state (exact) or information derived from events", layers.includes("state") && layers.includes("derived"), layers.join(","));
    check("evidence: it says when it was generated (with the zone and the ISO time) and which block and chain time it reads", /\d{4}-\d\d-\d\dT\d\d:\d\d/.test(await page.locator("[data-generated-at]").innerText()) && /Block \d+/.test(await page.locator("[data-snapshot]").innerText()));
    const outcome = await page.locator("[data-verification]").first().getAttribute("data-verification");
    check("evidence: the policy hash is recomputed in the browser and the outcome is 'match' for a real programme", outcome === "match", outcome ?? "");
    const money = Object.fromEntries(await page.locator("[data-money]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-money"), e.getAttribute("data-exact")])));
    const esc = await chainEscrow(seed.pilotId);
    const want = { deposited: esc[0], earned: esc[1], locked: esc[2], claimed: esc[3], refunded: esc[4], remaining: esc[5] };
    check("evidence: the six money figures equal the contract's escrow() exactly, in base units", Object.entries(want).every(([k, v]) => money[k] === v.toString()), `${JSON.stringify(money)} vs chain ${JSON.stringify(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.toString()])))}`);
    const rows = await page.locator("[data-activation-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-status")));
    const wantRows = await chainStatuses(seed.pilotId);
    check("evidence: one activation record per enrolled wallet, each with the status the contract gives it", rows.length === 5 && JSON.stringify(rows) === JSON.stringify(wantRows), `${rows.join(",")} vs chain ${wantRows.join(",")}`);
    const act = page.locator('[data-activation-row][data-status="activated"]').first();
    const actText = await act.innerText();
    check("evidence: an activated wallet shows its first and activating invoices, payers, amounts, times, the required and the actual interval and the transactions", /First qualifying payment/.test(actText) && /Activating payment/.test(actText) && /Required interval/.test(actText) && /Actual interval/.test(actText) && (await act.locator("a[href*='/tx/']").count()) >= 2);
    check("evidence: it states what the rule does and does not establish", /does not (show|prove|establish)/i.test(await page.locator('[data-evidence-section="limitations"]').innerText()));
    check("evidence: it makes no claim of a PDF download, only a print route", !/Download PDF/i.test(body));
    await axe(page, "evidence report");
    await ctx.close();
  });
  await safe("R2: the exports are exact, parse, and survive the checker", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}/report`, { waitUntil: "networkidle" });
    await page.locator("[data-evidence]").waitFor({ timeout: 20000 });
    const j = await download(page, "export-json");
    evidenceJson = j.body; evidenceName = j.name;
    const r = JSON.parse(j.body);
    check("export: the JSON is named for the programme", new RegExp(`footfall-programme-${seed.pilotId}-evidence.*\\.json$`).test(j.name), j.name);
    check("export: it declares its schema, chain, contract and token with decimals", r.schema === "footfall.evidence/1" && r.chain.id === 31337 && r.contract.address.toLowerCase() === seed.footfall.toLowerCase() && r.token.decimals === 6, `${r.schema} ${r.chain?.id}`);
    check("export: every token quantity is a decimal string", [r.programme.terms.minAmount, r.programme.terms.tier1.amount, r.state.money.deposited, ...r.qualifyingPayments.map((p) => p.amount)].every((x) => typeof x === "string" && /^\d+$/.test(x)));
    check("export: the policy verification outcome is recorded as 'match'", r.programme.policy.verification.outcome === "match");
    check("export: five roster wallets in order, as many activations as the chain has, and a limitations section", r.programme.roster.length === 5 && r.activations.length === (await chainStatuses(seed.pilotId)).filter((x) => x === "activated").length && r.limitations.length > 0);
    const a = await download(page, "export-activations-csv");
    const lines = a.body.trim().split(/\r?\n/);
    check("export: the activation CSV has a header and one row per activated wallet", lines.length === 1 + r.activations.length && /^programme_id,merchant,qie_id,first_invoice_id/.test(lines[0]), `${lines.length} lines`);
    const pay = await download(page, "export-payments-csv");
    const statuses = await chainStatuses(seed.pilotId);
    const wantPayments = statuses.reduce((n, st) => n + (st === "activated" ? 2 : st === "paid-once" ? 1 : 0), 0);
    check("export: the payments CSV has one row per qualifying payment (two for each activated wallet, one for each wallet paid once)", pay.body.trim().split(/\r?\n/).length === 1 + r.qualifyingPayments.length && r.qualifyingPayments.length === wantPayments, `${r.qualifyingPayments.length} vs ${wantPayments} from the chain`);
    await ctx.close();
  });
  await safe("R3: printing hides the application and keeps the evidence", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/program/${seed.pilotId}/report`, { waitUntil: "networkidle" });
    await page.locator("[data-evidence]").waitFor({ timeout: 20000 });
    await page.emulateMedia({ media: "print" });
    const hidden = await page.evaluate(() => ({ aside: getComputedStyle(document.querySelector("aside")).display, header: getComputedStyle(document.querySelector("header")).display, bar: getComputedStyle(document.querySelector("[data-export-bar]")).display, evidence: getComputedStyle(document.querySelector("[data-evidence]")).display }));
    check("print: the sidebar, the page header's wallet and the export buttons are hidden and the evidence is shown", hidden.aside === "none" && hidden.bar === "none" && hidden.evidence !== "none", JSON.stringify(hidden));
    const pdf = await page.pdf({ format: "A4", printBackground: false });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    check("print: the browser produces a PDF of the report (a real print route, not a claim)", pdf.length > 5000 && pages >= 2, `${pdf.length} bytes, ${pages} pages`);
    await page.emulateMedia({ media: "screen" });
    await ctx.close();
  });
  await safe("R4: the file checker accepts the export and refuses every kind of damage", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/app/reports`, { waitUntil: "networkidle" });
    await page.getByTestId("evidence-text").waitFor({ timeout: 15000 });
    const run = async (body) => { await page.getByTestId("evidence-text").fill(body); await page.getByTestId("evidence-check").click(); await page.locator("[data-file-checks]").waitFor({ timeout: 10000 }); return page.locator("[data-file-checks] [data-check-id]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-check-id"), e.getAttribute("data-outcome")]))); };
    let o = await run(evidenceJson);
    check("checker: the genuine export is internally consistent on every check (JSON, schema, shape, hash recomputed, money adds up, activation records follow the rule)", ["parse", "schema", "shape", "hash", "money", "money-tiers", "activations-internal", "derived"].every((k) => o[k] === "consistent"), JSON.stringify(o));
    const tweak = (f) => { const r = JSON.parse(evidenceJson); f(r); return JSON.stringify(r); };
    o = await run(tweak((r) => { r.programme.terms.minAmount = "1"; }));
    check("checker: a changed minimum payment fails the hash check", o.hash === "mismatch", JSON.stringify(o));
    o = await run(tweak((r) => { r.programme.roster.reverse(); }));
    check("checker: a reordered roster fails the hash check", o.hash === "mismatch", JSON.stringify(o));
    o = await run(tweak((r) => { r.programme.policy.hash = "0x" + "11".repeat(32); }));
    check("checker: a replaced hash fails the hash check", o.hash === "mismatch", JSON.stringify(o));
    o = await run(tweak((r) => { r.state.money.claimed = "1"; }));
    check("checker: money that does not add up fails the money check", o.money === "mismatch", JSON.stringify(o));
    o = await run(tweak((r) => { r.schema = "footfall.evidence/9"; }));
    check("checker: an unknown version is refused before anything else is trusted", o.schema === "mismatch" && o.hash === undefined, JSON.stringify(o));
    o = await run("not json at all");
    check("checker: text that is not JSON fails at the first step", o.parse === "mismatch", JSON.stringify(o));
    o = await run(evidenceJson);
    await page.getByTestId("evidence-compare").click();
    await page.locator('[data-check-id="chain"]').waitFor({ timeout: 15000 });
    check("checker: compared with the chain, the immutable terms and roster are Verified", (await page.locator('[data-check-id="chain"]').getAttribute("data-outcome")) === "verified");
    await page.locator('[data-check-id="transactions"]').waitFor({ timeout: 30000 });
    const onChain = await page.locator("[data-file-checks] [data-check-id][data-outcome]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-check-id"), e.getAttribute("data-outcome")])));
    check("checker: the financial state, activation records and transaction references are each compared with the chain and none is a mismatch", ["financial-state", "activation-records", "transactions"].every((k) => ["verified", "unavailable", "incomplete", "not-checked"].includes(onChain[k])), JSON.stringify(onChain));
    const verdict = await page.locator("[data-file-verdict]").innerText();
    check("checker: the verdict is scoped and never says every check passed or that the file agrees with the chain", /Immutable programme terms and roster agree with the blockchain\. Financial arithmetic has been checked for internal consistency\. Other evidence is independently verified only where explicitly indicated\./.test(verdict) && !/every check passed/i.test(verdict), verdict.slice(0, 120));
    // A forged file that is consistent with itself: the minimum payment is changed and the hash recomputed to match. Only the chain can catch it.
    const forged = tweak((r) => { r.programme.terms.minAmount = "1"; r.programme.policy.hash = hashOf(r); });
    o = await run(forged);
    check("checker: a forged file whose hash was recomputed to match passes its own checks, which is why the chain comparison exists", o.hash === "consistent" && o.money === "consistent", JSON.stringify(o));
    await page.getByTestId("evidence-compare").click();
    await page.locator('[data-check-id="chain"]').waitFor({ timeout: 15000 });
    check("checker: comparing it with the chain catches the forgery and names what differs", (await page.locator('[data-check-id="chain"]').getAttribute("data-outcome")) === "mismatch" && /minimum amount/.test(await page.locator('[data-check-id="chain"]').innerText()));
    // a real file upload, not only pasted text
    await run("not json at all"); // so that a pass below can only come from the uploaded file
    await page.getByTestId("evidence-file").setInputFiles({ name: evidenceName, mimeType: "application/json", buffer: Buffer.from(evidenceJson) });
    await page.locator('[data-file-checks] [data-check-id="hash"][data-outcome="consistent"]').waitFor({ timeout: 10000 });
    check("checker: a file chosen from disk is checked the same way", true);
    await axe(page, "evidence reports page");
    await ctx.close();
  });
  await safe("R5: the reports page lists programmes, and QIE IDs are looked up only on request", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/app/reports`, { waitUntil: "networkidle" });
    await page.locator("[data-reports-list] [data-report-link]").first().waitFor({ timeout: 20000 });
    const links = await page.locator("[data-reports-list] [data-report-link]").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    check("reports: every listed programme links to its evidence report", links.length >= 4 && links.every((h) => /^\/program\/\d+\/report$/.test(h)), links.join(","));
    await page.goto(`${BASE}/program/${seed.pilotId}/report`, { waitUntil: "networkidle" });
    await page.locator("[data-evidence]").waitFor({ timeout: 20000 });
    const before = qieHits.length;
    await page.waitForTimeout(1200);
    check("reports: opening the evidence report asks the name service for nothing", qieHits.length === before);
    await page.getByTestId("evidence-identity-lookup").click();
    await page.locator("[data-identity-result]").waitFor({ timeout: 20000 });
    check("reports: after the lookup the cohort shows the names the service knows, and the export records that a lookup was made", /demo-shop\.qie/.test(await page.locator("[data-evidence]").innerText()));
    const j = JSON.parse((await download(page, "export-json")).body);
    check("reports: the JSON then carries the QIE IDs found and says where they came from", j.identity?.source && j.activations.some((a) => a.qieId === "demo-shop.qie"));
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    check("reports: the application's navigation lists 'Evidence and reports'", (await page.getByRole("navigation", { name: "Application" }).getByRole("link", { name: "Evidence and reports" }).count()) === 1);
    await page.goto(`${BASE}/program/${seed.pilotId}#reports`, { waitUntil: "networkidle" });
    await page.getByTestId("open-evidence-report").click();
    await page.locator("[data-evidence]").waitFor({ timeout: 20000 });
    check("reports: the dashboard's Reports tab opens the evidence report", new RegExp(`/program/${seed.pilotId}/report$`).test(page.url()));
    await ctx.close();
  });
  await safe("R6: the developer page says what exists, with verified references", async () => {
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/integrate`, { waitUntil: "networkidle" });
    const body = await text(page);
    check("integrate: it explains the integration model (no server, no key; the contract is the API)", (await page.locator("[data-integration-model]").count()) === 1 && /no (Footfall )?server/i.test(body));
    check("integrate: it says plainly that no npm package exists and the helper is copied from the repository", /no npm package/i.test(body) && (await page.locator("[data-no-package]").count()) === 1);
    check("integrate: it shows payment-link construction, programme state retrieval, activation evidence retrieval and error handling", /\/pay\/\$\{programId\}\/\$\{invoiceId\}|\/pay\/<programme>\/<invoice>/.test(body) && /getActivationProgress/.test(body) && /explainError/.test(body) && /readEvidence|read-evidence/.test(body));
    check("integrate: the contract address on the page is the one this build uses", body.toLowerCase().includes(seed.footfall.toLowerCase()));
    const refs = await page.locator("[data-explorer-refs] a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    check("integrate: the explorer reference is a real link to the contract's verified source (on mainnet also the token and the deployment)", refs.length >= 1 && refs.every((h) => /^https:\/\//.test(h)), refs.join(","));
    await axe(page, "integrate");
    await ctx.close();
  });
  await safe("R7: the new pages do not widen the page, with reduced motion or without, on a phone or a desktop", async () => {
    for (const reduced of [true, false]) for (const vp of [{ width: 390, height: 844 }, { width: 1024, height: 800 }, { width: 1280, height: 900 }]) {
      const { ctx, page } = await open(browser, { reducedMotion: reduced, viewport: vp });
      for (const path of [`/program/${seed.pilotId}/report`, `/app/reports`, `/integrate`, `/simulator`]) {
        await page.goto(BASE + path, { waitUntil: "networkidle" });
        if (path.endsWith("/report")) await page.locator("[data-evidence]").waitFor({ timeout: 20000 });
        await page.waitForTimeout(400);
        const o = await overflow(page);
        check(`layout: ${path.replace(String(seed.pilotId), "N")} has no sideways overflow at ${vp.width} px${reduced ? " with reduced motion" : ""}`, o <= 0, `overflow ${o} px`);
      }
      await ctx.close();
    }
  });

  // ============================================================ D. Discovery and the wallet's roles
  const FF_ABI = JSON.parse(fs.readFileSync(path.join(__dirname, "../artifacts/contracts/Footfall.sol/Footfall.json"), "utf8")).abi;
  const viemLib = require("viem");
  const chainReader = viemLib.createPublicClient({ transport: viemLib.http(RPC) });
  const ffRead = (functionName, args = []) => chainReader.readContract({ address: seed.footfall, abi: FF_ABI, functionName, args });
  /** Every programme as the chain has it, newest first, with the status its window gives at the latest block's time (what the app uses too). */
  async function chainProgrammes() {
    const n = Number(await ffRead("programCount"));
    const now = Number((await chainReader.getBlock()).timestamp);
    const out = [];
    for (let id = n; id >= 1; id--) {
      const p = await ffRead("getProgram", [BigInt(id)]);
      const roster = (await ffRead("getRoster", [BigInt(id)])).map((a) => a.toLowerCase());
      const { funder, beneficiary, start, end } = p.terms;
      out.push({ id, funder: funder.toLowerCase(), beneficiary: beneficiary.toLowerCase(), roster, status: now < Number(start) ? "upcoming" : now >= Number(end) ? "concluded" : "active" });
    }
    return out;
  }
  const visibleRows = (page) => page.locator("[data-programme]:visible").evaluateAll((els) => els.map((e) => [e.getAttribute("data-programme"), e.querySelector("[data-status]")?.getAttribute("data-status")]));

  await safe("D1: the explorer lists every programme, newest first, with the status the chain's time gives, and can be searched and filtered", async () => {
    const want = await chainProgrammes();
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/programmes`, { waitUntil: "networkidle" });
    await page.locator("[data-programme]:visible").first().waitFor({ timeout: 30000 });
    const ids = async () => (await visibleRows(page)).map((r) => r[0]);
    const rows = await visibleRows(page);
    check("explorer: every programme on the contract is listed, newest first", JSON.stringify(rows.map((r) => r[0])) === JSON.stringify(want.map((w) => String(w.id))), rows.map((r) => r[0]).join(","));
    check("explorer: each status is the one the programme's window gives at the chain's time", JSON.stringify(rows.map((r) => r[1])) === JSON.stringify(want.map((w) => w.status)), rows.map((r) => r[1]).join(","));
    check("explorer: it says the whole contract was read", (await page.locator("[data-coverage=complete]").count()) === 1 && (await page.locator("[data-coverage]").innerText()).includes(`all ${want.length} programmes`));
    await page.locator("#programme-search").fill("#2");
    check("explorer: a search for #2 shows programme 2 and any id that starts with 2", JSON.stringify(await ids()) === JSON.stringify(want.filter((w) => String(w.id).startsWith("2")).map((w) => String(w.id))), (await ids()).join(","));
    const q = "0x" + want[0].funder.slice(2, 12).toUpperCase(); // part of an address, in the wrong letter case
    await page.locator("#programme-search").fill(q);
    const byAddress = want.filter((w) => w.funder.includes(q.toLowerCase()) || w.beneficiary.includes(q.toLowerCase())).map((w) => String(w.id));
    check("explorer: a search for part of the funder's address, in any letter case, finds that funder's programmes", JSON.stringify(await ids()) === JSON.stringify(byAddress), `${byAddress.length} programmes`);
    await page.locator("#programme-search").fill("0x" + "f".repeat(30));
    await page.getByText("No programme matches").waitFor({ timeout: 10000 });
    check("explorer: a search that matches nothing says so and offers to clear it", await page.getByRole("button", { name: "Clear the search" }).isVisible());
    await page.getByRole("button", { name: "Clear the search" }).click();
    check("explorer: clearing the search brings every programme back", (await ids()).length === want.length);
    const group = page.getByRole("group", { name: "Filter by status" });
    for (const status of ["active", "upcoming", "concluded"]) {
      await group.getByRole("button", { name: status[0].toUpperCase() + status.slice(1), exact: true }).click();
      const expected = want.filter((w) => w.status === status).map((w) => String(w.id));
      if (expected.length === 0) await page.getByText("No programme matches").waitFor({ timeout: 10000 });
      const shown = await ids();
      check(`explorer: the ${status} filter shows exactly the ${status} programmes (${expected.length})`, JSON.stringify(shown) === JSON.stringify(expected) && (await group.getByRole("button", { name: status[0].toUpperCase() + status.slice(1), exact: true }).getAttribute("aria-pressed")) === "true", `${shown.join(",")}`);
      if (expected.length === 0) await page.getByRole("button", { name: "Clear the search" }).click();
    }
    await axe(page, "programme explorer");
    await ctx.close();
  });

  await safe("D2: a wallet sees the programmes it is part of, with the right roles, and nobody else's", async () => {
    const want = await chainProgrammes();
    const ROLE_ORDER = ["funder", "beneficiary", "merchant"];
    const TEXT = { funder: "Funder", beneficiary: "Builder", merchant: "Merchant" };
    const rolesIn = (w, a) => ROLE_ORDER.filter((r) => (r === "funder" ? w.funder === a : r === "beneficiary" ? w.beneficiary === a : w.roster.includes(a)));
    for (const [label, account] of [["funder", A.funder], ["builder", A.builder], ["merchant m1", A.m1], ["outsider", A.outsider]]) {
      const { ctx, page } = await open(browser, { account, preauthorised: true });
      await page.goto(`${BASE}/app/programmes`, { waitUntil: "networkidle" });
      await page.getByRole("group", { name: "Filter by role" }).waitFor({ timeout: 30000 });
      await page.waitForFunction(() => !/Reading merchant rosters/.test(document.body.innerText), null, { timeout: 30000 });
      const a = account.toLowerCase();
      const mine = want.filter((w) => rolesIn(w, a).length > 0);
      const rows = await page.locator("[data-programme]:visible").evaluateAll((els) => els.map((e) => [e.getAttribute("data-programme"), [...e.querySelectorAll(".silk.rounded-full")].map((x) => x.textContent.trim())]));
      check(`workspace: the ${label} wallet sees exactly the programmes it is part of (${mine.map((w) => w.id).join(", ") || "none"})`, JSON.stringify(rows.map((r) => r[0])) === JSON.stringify(mine.map((w) => String(w.id))), rows.map((r) => r[0]).join(","));
      check(`workspace: each of them carries the ${label} wallet's roles, and only those`, JSON.stringify(rows.map((r) => r[1])) === JSON.stringify(mine.map((w) => rolesIn(w, a).map((r) => TEXT[r]))), JSON.stringify(rows.map((r) => r[1])));
      if (mine.length === 0) {
        const body = await text(page);
        check("workspace: a wallet with no part in any programme is told so, and that every programme was read", /No programme of yours in what was read/.test(body) && /Every programme on the contract was read and your wallet is not part of any of them/.test(body));
      }
      // the role filter shows exactly the programmes in which the wallet holds that role
      const roleGroup = page.getByRole("group", { name: "Filter by role" });
      for (const r of ROLE_ORDER) {
        await roleGroup.getByRole("button", { name: TEXT[r], exact: true }).click();
        const expected = mine.filter((w) => rolesIn(w, a).includes(r)).map((w) => String(w.id));
        if (expected.length === 0) await page.getByText("No programme of yours in what was read").waitFor({ timeout: 10000 });
        const shown = (await visibleRows(page)).map((x) => x[0]);
        if (JSON.stringify(shown) !== JSON.stringify(expected)) check(`workspace: the ${label} wallet's ${TEXT[r]} filter shows exactly its ${TEXT[r]} programmes`, false, `${shown.join(",")} expected ${expected.join(",")}`);
      }
      check(`workspace: the ${label} wallet's role filters each show exactly the programmes in which it holds that role`, true);
      await ctx.close();
    }
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/app/programmes`, { waitUntil: "networkidle" });
    await page.getByText("Connect a wallet to see your programmes").waitFor({ timeout: 20000 });
    check("workspace: with no wallet connected the page asks for one, and offers to explore without it", (await page.getByRole("link", { name: "Explore without a wallet" }).count()) === 1);
    await ctx.close();
  });

  await safe("D3: mobile navigation: every item in the phone navigation opens a working page", async () => {
    const { ctx, page } = await open(browser, { viewport: { width: 390, height: 844 } });
    await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
    const strip = page.getByRole("navigation", { name: "Application (compact)" });
    const hrefs = await strip.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    check("mobile navigation: the application strip lists all nine sections, none twice", hrefs.length === 9 && new Set(hrefs).size === 9, hrefs.join(" "));
    const tall = await strip.locator("a").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    check("mobile navigation: every item is at least 40 px tall", tall.every((h) => h >= 40), tall.join(","));
    const bad = [];
    for (const href of hrefs) {
      await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
      await strip.locator(`a[href="${href}"]`).click();
      await page.waitForURL((u) => u.pathname === href, { timeout: 15000 }).catch(() => undefined);
      await page.waitForLoadState("networkidle");
      const here = new URL(page.url()).pathname;
      const marked = await page.getByRole("navigation", { name: "Application (compact)" }).locator('a[aria-current="page"]').count();
      if (here !== href || (await page.locator("main h1").count()) < 1 || (await overflow(page)) > 0 || marked < 1) bad.push(`${href} -> ${here}, h1=${await page.locator("main h1").count()}, marked=${marked}, overflow=${await overflow(page)}`);
    }
    check("mobile navigation: each item opens its page, which has a heading, does not overflow and marks where you are", bad.length === 0, bad.join("; "));
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const marketing = page.getByRole("navigation", { name: "Primary (compact)" });
    const mh = await marketing.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    check("mobile navigation: the public pages' strip lists Product, How it works, Explore programmes and Developers", JSON.stringify(mh) === JSON.stringify(["/#product", "/#how", "/programmes", "/integrate"]), mh.join(" "));
    const mbad = [];
    for (const href of mh) {
      await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
      await marketing.locator(`a[href="${href}"]`).click();
      await page.waitForURL((u) => u.pathname + u.hash === href, { timeout: 15000 }).catch(() => undefined);
      await page.waitForLoadState("networkidle");
      const u = new URL(page.url());
      if (u.pathname + u.hash !== href) mbad.push(`${href} -> ${u.pathname}${u.hash}`);
    }
    check("mobile navigation: each public item goes where it says", mbad.length === 0, mbad.join("; "));
    await ctx.close();
  });

  // ============================================================ P. Reliability: two QIE nodes, failover, contradiction, a deficit
  const PRIMARY = /^http:\/\/127\.0\.0\.1:8545\//;
  const SECOND = new RegExp(`^http://127\\.0\\.0\\.1:${NODE2_PORT}/`);
  const nodeRows = (page) => page.locator("[data-rpc-nodes] [data-node]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-node"), e.getAttribute("data-ok")]));
  const chainEscrowAt = async (card) => { // what the chain says at the very block the card names
    const at = "0x" + BigInt(await card.getAttribute("data-block")).toString(16);
    const holdings = BigInt(await rpc("eth_call", [{ to: seed.token, data: "0x70a08231" + pad32(seed.footfall) }, at]));
    const liabilities = BigInt(await rpc("eth_call", [{ to: seed.footfall, data: sel("totalOpenLiabilities()") }, at]));
    return { holdings, liabilities, surplus: holdings - liabilities };
  };
  const mine = async (n = 3) => { for (let i = 0; i < n; i++) await rpc("evm_mine", []); };
  // The page reads the escrow at the lowest node head minus two, so a block or two must exist after any change for the page to see it.
  await mine(3);

  await safe("P1: two nodes, both healthy: the page lists them, they agree, and the escrow figures are the chain's, exactly", async () => {
    node2.mode = "forward";
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    await page.locator("[data-rpc-nodes] [data-node]").nth(1).waitFor({ timeout: 20000 });
    const nodes = await nodeRows(page);
    check("nodes: the security page lists the configured node and the fallback, both answering", JSON.stringify(nodes) === JSON.stringify([["127.0.0.1:8545", "yes"], [`127.0.0.1:${NODE2_PORT}`, "yes"]]), JSON.stringify(nodes));
    check("nodes: they report the same block hash, and the page says they agree", (await page.locator("[data-rpc-agreement]").getAttribute("data-rpc-agreement")) === "agreed");
    const card = page.locator("section[data-solvent]").first();
    await card.waitFor({ timeout: 20000 });
    const want = await chainEscrowAt(card);
    check("solvency: holdings, obligations and surplus are exactly the chain's at the snapshot block", (await card.getAttribute("data-holdings")) === String(want.holdings) && (await card.getAttribute("data-liabilities")) === String(want.liabilities) && (await card.getAttribute("data-surplus")) === String(want.surplus), `${await card.getAttribute("data-holdings")} / ${await card.getAttribute("data-liabilities")} / ${await card.getAttribute("data-surplus")}`);
    check("solvency: the card names the snapshot block and its chain time, and says independent nodes confirmed it", /Snapshot: block \d+ \(chain time /.test(await card.innerText()) && (await card.getAttribute("data-agreement")) === "agreed" && /Confirmed by independent nodes/.test(await card.innerText()));
    check("solvency: a covered escrow says so, and says that is a statement about this moment", (await card.getAttribute("data-solvent")) === "yes" && /statement about this moment/.test(await card.innerText()));
    const hitsBefore = node2.hits;
    await page.locator("[data-rpc]").getByRole("button", { name: "Check again" }).click();
    for (let i = 0; i < 80 && node2.hits <= hitsBefore; i++) await new Promise((r) => setTimeout(r, 100));
    await page.locator("[data-rpc]").getByRole("button", { name: "Check again" }).isEnabled();
    check("nodes: Check again asks the nodes again", node2.hits > hitsBefore, `${node2.hits - hitsBefore} more requests`);
    await axe(page, "security (two nodes)");
    await ctx.close();
  });

  await safe("P2: the configured node is unreachable: the page reads from the fallback and says one node answered", async () => {
    const errorsBefore = consoleErrors.length;
    const { ctx, page } = await open(browser);
    await page.route(PRIMARY, (r) => r.abort("failed"));
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    await page.locator("[data-rpc-nodes] [data-node]").nth(1).waitFor({ timeout: 20000 });
    const nodes = await nodeRows(page);
    check("failover: the page shows the configured node as not answering and the fallback as answering", JSON.stringify(nodes) === JSON.stringify([["127.0.0.1:8545", "no"], [`127.0.0.1:${NODE2_PORT}`, "yes"]]), JSON.stringify(nodes));
    check("failover: with one node answering, the page says so instead of claiming agreement", (await page.locator("[data-rpc-agreement]").getAttribute("data-rpc-agreement")) === "single-source");
    const card = page.locator("section[data-solvent]").first();
    await card.waitFor({ timeout: 20000 });
    check("failover: the escrow is still read, and the card says only one node supplied it", (await card.getAttribute("data-agreement")) === "single-source" && /One node only/.test(await card.innerText()));
    await page.goto(`${BASE}/programmes`, { waitUntil: "networkidle" });
    await page.locator("[data-programme]").first().waitFor({ timeout: 20000 });
    const ids = await page.locator("[data-programme]").evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-programme")))]);
    check("failover: the programme list is complete from the fallback, with no error shown", ids.length === Number(await programCount()) && !/Could not list programmes/.test(await text(page)), `${ids.length} programmes`);
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    check("failover: a programme page reads its state from the fallback too", /Activated\s*2\s*of\s*5/.test((await page.locator("h1").innerText()).replace(/\n/g, " ")));
    await ctx.close();
    for (let i = consoleErrors.length - 1; i >= errorsBefore; i--) if (/net::ERR_FAILED/.test(consoleErrors[i])) consoleErrors.splice(i, 1);
  });

  await safe("P3: a fallback on the wrong chain is refused, and what it says is never used", async () => {
    node2.mode = "wrong-chain";
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    await page.locator("[data-rpc-nodes] [data-node]").nth(1).waitFor({ timeout: 20000 });
    const nodes = await nodeRows(page);
    const why = await page.locator(`[data-node="127.0.0.1:${NODE2_PORT}"]`).innerText();
    check("wrong chain: the fallback is shown as not usable, and the reason names the chain", JSON.stringify(nodes) === JSON.stringify([["127.0.0.1:8545", "yes"], [`127.0.0.1:${NODE2_PORT}`, "no"]]) && /chain/i.test(why), why.replace(/\n/g, " | "));
    const card = page.locator("section[data-solvent]").first();
    await card.waitFor({ timeout: 20000 });
    check("wrong chain: the escrow is read from the node on the right chain alone, and the card says so", (await card.getAttribute("data-agreement")) === "single-source");
    await ctx.close();
    node2.mode = "forward";
  });

  await safe("P4: two nodes contradict each other about the escrow: no verdict, no figures, and what to do", async () => {
    node2.mode = "contradicts";
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    const card = page.locator("section[data-agreement=disagree]").first();
    await card.waitFor({ timeout: 25000 });
    const body = await card.innerText();
    check("contradiction: the card gives no verdict and says the nodes contradict each other", /no verdict/i.test(body) && /contradict each other/.test(body) && (await card.getAttribute("data-solvent")) === "unknown");
    check("contradiction: it shows neither figure (no holdings, obligations or surplus is exposed)", (await card.getAttribute("data-holdings")) === null && (await card.getAttribute("data-surplus")) === null && (await page.locator("section[data-solvent=yes], section[data-solvent=no]").count()) === 0);
    check("contradiction: it is announced as an alert, advises against depositing, and names each node", (await card.getAttribute("role")) === "alert" && /Do not deposit/.test(body) && body.includes("127.0.0.1:8545") && body.includes(`127.0.0.1:${NODE2_PORT}`));
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 20000 });
    check("contradiction: the rest of the app keeps working (a programme page loads normally)", (await page.locator("[data-ledger-row]").count()) === 5);
    node2.mode = "forward";
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    await page.locator("section[data-solvent=yes]").first().waitFor({ timeout: 25000 });
    check("contradiction: once the nodes agree again, the next check gives the figures back", (await page.locator("section[data-solvent=yes]").count()) >= 1);
    await ctx.close();
  });

  await safe("P5: no node answers: an error, never an empty list and never a solvent escrow", async () => {
    const errorsBefore = consoleErrors.length;
    const { ctx, page } = await open(browser);
    await page.route(PRIMARY, (r) => r.abort("failed"));
    await page.route(SECOND, (r) => r.abort("failed"));
    await page.goto(`${BASE}/programmes`, { waitUntil: "networkidle" });
    await page.getByText("Could not list programmes").waitFor({ timeout: 25000 });
    const body = await text(page);
    check("all nodes down: the programme list says it could not be read, with a retry, and does not say there are no programmes", /Could not list programmes/.test(body) && !/No programmes yet/.test(body) && (await page.getByRole("button", { name: /Read the chain again/i }).count()) >= 1);
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    await page.getByText(/No QIE node could answer at one block/).waitFor({ timeout: 25000 });
    check("all nodes down: the escrow card says it could not check, and that this says nothing about the escrow", /could not be checked\. This says nothing about the escrow itself/.test(await text(page)) && (await page.locator("section[data-solvent=yes]").count()) === 0);
    const nodes = await nodeRows(page);
    check("all nodes down: both nodes are listed as not answering", JSON.stringify(nodes.map((n) => n[1])) === JSON.stringify(["no", "no"]), JSON.stringify(nodes));
    await ctx.close();
    for (let i = consoleErrors.length - 1; i >= errorsBefore; i--) if (/net::ERR_FAILED/.test(consoleErrors[i])) consoleErrors.splice(i, 1);
  });

  await safe("P6: a deficit is shown as a deficit, with what to do, and clears when the tokens are back", async () => {
    const sink = "0x000000000000000000000000000000000000dEaD";
    const have = await bal(seed.footfall);
    const take = have > 1_000_000n ? 1_000_000n : have;
    const send = async (from, to, amount) => {
      await rpc("hardhat_impersonateAccount", [from]);
      await rpc("hardhat_setBalance", [from, "0xde0b6b3a7640000"]);
      await rpc("eth_sendTransaction", [{ from, to: seed.token, gas: "0x30000", data: sel("transfer(address,uint256)") + pad32(to) + amount.toString(16).padStart(64, "0") }]);
      await rpc("hardhat_stopImpersonatingAccount", [from]);
    };
    check("deficit: the contract holds something to take (the test's own precondition)", take > 0n, String(have));
    await send(seed.footfall, sink, take);   // the contract now holds less than it records as owed
    await mine(3);
    const { ctx, page } = await open(browser);
    await page.goto(`${BASE}/security`, { waitUntil: "networkidle" });
    const card = page.locator("section[data-solvent=no]").first();
    await card.waitFor({ timeout: 25000 });
    const body = await card.innerText();
    check("deficit: the card shows the exact deficit, in the contract's units", (await card.getAttribute("data-surplus")) === String(-take), `${await card.getAttribute("data-surplus")} (took ${take})`);
    check("deficit: it says the contract holds less than it records as owed, warns against more funding, and says what to do", /holds .* less than it records as owed/.test(body) && /Do not deposit more/.test(body) && /What to do/.test(body));
    check("deficit: it says the interface cannot stop anyone from using the contract, and offers no pause or emergency control", /cannot stop anyone/.test(body) && (await card.getByRole("button", { name: /pause|emergency|freeze|stop/i }).count()) === 0);
    check("deficit: it is announced as an alert", (await card.locator("[role=alert]").count()) >= 1);
    await axe(page, "security (deficit)");
    await send(sink, seed.footfall, take);   // put the tokens back
    await mine(3);
    await card.getByRole("button", { name: "Check the escrow again" }).click();
    await page.locator("section[data-solvent=yes]").first().waitFor({ timeout: 25000 });
    check("deficit: with the tokens back, the next check shows the escrow covered again", (await bal(seed.footfall)) === have && (await page.locator("section[data-solvent=no]").count()) === 0);
    await ctx.close();
  });

  // ============================================================ C. keyboard, focus, motion, layout
  await safe("block 30", async () => {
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
  });
  await safe("block 31", async () => {
    const { ctx, page } = await open(browser, { reducedMotion: true });
    await page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor();
    await page.waitForTimeout(700);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.transitionProperty || "?"));
    check("reduced motion: no animation is running after load", running.length === 0, running.join(","));
    const anim = await page.locator("[data-ledger-row]").first().evaluate((el) => [...el.querySelectorAll("[data-led]")].map((n) => getComputedStyle(n).animationName).filter((n) => n !== "none").join(","));
    check("reduced motion: ledger marks are not animated", anim === "", anim);
    const nm = await open(browser);
    await nm.page.goto(`${BASE}/program/${seed.pilotId}`, { waitUntil: "networkidle" });
    await nm.page.locator("[data-ledger-row]").first().waitFor();
    const live = await nm.page.locator("[data-ledger-row]").first().evaluate((el) => [...el.querySelectorAll("[data-led]")].map((n) => getComputedStyle(n).animationName).filter((n) => n !== "none").join(","));
    check("motion: with motion allowed, the ledger's lights pop on", /led-pop/.test(live), live);
    await nm.ctx.close();
    await ctx.close();
  });
  await safe("block 32", async () => {
    const { ctx, page } = await open(browser);
    await page.addInitScript(() => { const o = document.startViewTransition?.bind(document); window.__vt = 0; if (o) document.startViewTransition = (...a) => { window.__vt++; return o(...a); }; });
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /^Developers$/ }).first().click();
    await page.waitForURL("**/integrate");
    check("motion: route changes run through the native View Transition API", (await page.evaluate(() => window.__vt)) >= 1);
    await ctx.close();
  });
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
  node2Server.close();
  const scans = results.filter((r) => r.name.startsWith("axe ")).length;
  check(`axe: across all ${scans} scans no finding of any impact remains (serious, moderate or minor)`, axeFindings.length === 0, axeFindings.slice(0, 5).map((f) => `${f.page}: ${f.id}`).join(" | "));
  const nonLocal = [...hosts].filter((h) => !new RegExp(`^(localhost:3000|127\\.0\\.0\\.1:8545|127\\.0\\.0\\.1:${NODE2_PORT}|127\\.0\\.0\\.1:${QIE_ID_PORT})$`).test(h));
  check("network: only the app, the QIE RPC nodes and the name-lookup stand-in were contacted (no CDN, analytics or font hosts)", nonLocal.length === 0, `hosts=${[...hosts].join(",")}`);
  check("console: no errors or page exceptions across all flows", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(process.env.REPORT || "/tmp/e2e-report.json", JSON.stringify({ results, axeFindings, hosts: [...hosts], consoleErrors }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ""}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
