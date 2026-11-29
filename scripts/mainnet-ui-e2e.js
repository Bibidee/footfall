/**
 * End-to-end test of the PRODUCTION web app against QIE MAINNET, driven through the real interface in Chromium.
 *
 * A second labelled rehearsal programme is created, run and settled entirely through the UI: create and fund (funder),
 * invoices (three merchants), checkout with approval (customer), repeat payments after the interval, tier 1 claim
 * (anyone), and a tier 2 refund after the window ends. After every stage the dashboard is compared with direct
 * contract reads. Amounts are tiny (tiers 0.02 and 0.03 QUSDC, invoices 0.01 QUSDC).
 *
 * Wallets: five throwaway keys (funder from .env, builder/m1/m2/m3/customer from .keys.local.json, both gitignored).
 * The page gets a standard EIP-1193 provider whose signing happens in THIS process; a key never enters the page.
 * Nothing is logged except addresses and transaction hashes.
 *
 * Usage (production build with the mainnet environment, served on port 3002):
 *   set -a; . web/.env.example; set +a; npx next build web; npx next start web -p 3002 &
 *   NODE_USE_ENV_PROXY=1 NODE_PATH="$(npm root -g)" BASE=http://localhost:3002 node scripts/mainnet-ui-e2e.js
 * State is kept in /tmp/mainnet-e2e-state.json so a re-run resumes after the last finished stage.
 */
const { createRequire } = require("node:module");
const req = createRequire(__dirname + "/../package.json");
const { chromium } = require("playwright");
const { createPublicClient, createWalletClient, defineChain, erc20Abi, http, formatUnits, parseUnits } = req("viem");
const { privateKeyToAccount } = req("viem/accounts");
req("dotenv").config({ path: __dirname + "/../.env", quiet: true });
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE ?? "http://localhost:3002";
const RPC = "https://rpc1mainnet.qie.digital";
const EXPLORER_HOST = "mainnet.qie.digital";
const QUSDC = "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5";
const FOOTFALL = JSON.parse(fs.readFileSync(path.join(__dirname, "../deployments/qie-1990.json"), "utf8")).address;
const STATE_FILE = process.env.STATE ?? "/tmp/mainnet-e2e-state.json";
const OUT_FILE = path.join(__dirname, "../docs/audit/mainnet-e2e.json");
const U = (s) => parseUnits(s, 6);
const qie = defineChain({ id: 1990, name: "QIE Mainnet", nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain: qie, transport: http(RPC, { timeout: 30_000, retryCount: 3 }) });

// -------------------------------------------------------------------------------------------------- wallets
const localKeys = JSON.parse(fs.readFileSync(path.join(__dirname, "../.keys.local.json"), "utf8"));
const KEYS = { funder: process.env.DEPLOYER_PRIVATE_KEY, builder: localKeys.builder, m1: localKeys.m1, m2: localKeys.m2, m3: localKeys.m3, customer: localKeys.customer };
for (const [r, k] of Object.entries(KEYS)) if (!k) throw new Error(`missing key for ${r}`);
const ACCT = Object.fromEntries(Object.entries(KEYS).map(([r, k]) => [r, privateKeyToAccount(k)]));
const ADDR = Object.fromEntries(Object.entries(ACCT).map(([r, a]) => [r, a.address]));
const wallet = (role) => createWalletClient({ account: ACCT[role], chain: qie, transport: http(RPC, { timeout: 30_000, retryCount: 3 }) });
const qusdc = (a) => pub.readContract({ address: QUSDC, abi: erc20Abi, functionName: "balanceOf", args: [a] });

// -------------------------------------------------------------------------------------------------- bookkeeping
const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : { done: [], checks: [], txs: {}, notes: {} };
const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const t0 = Date.now();
const stamp = () => `[${String(Math.round((Date.now() - t0) / 1000)).padStart(5)}s]`;
const log = (...a) => console.log(stamp(), ...a);
function check(name, ok, detail = "") {
  state.checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  save();
  console.log(`${stamp()} ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + String(detail).slice(0, 200) : ""}`);
}
async function stage(name, fn) {
  if (state.done.includes(name)) return log(`skip (already done): ${name}`);
  log(`== ${name}`);
  await fn();
  state.done.push(name);
  save();
}
const hosts = new Set();
const consoleErrors = [];
const traffic = { rpcLogs: 0, rpcCalls: 0, explorerOk: 0, explorerFail: 0, qieOk: 0, qieFail: 0, qieAsked: new Set() };

// -------------------------------------------------------------------------------------------------- browser with a key-backed wallet
let browser;
async function openAs(role, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`console: ${m.text()}`); });
  page.on("request", (r) => {
    let u; try { u = new URL(r.url()); } catch { return; }
    hosts.add(u.host);
    if (u.href.startsWith(RPC) && r.method() === "POST") {
      try { const b = JSON.parse(r.postData() || "[]"); for (const c of Array.isArray(b) ? b : [b]) { traffic.rpcCalls++; if (c.method === "eth_getLogs") traffic.rpcLogs++; } } catch { /* ignore */ }
    }
  });
  page.on("response", (r) => {
    if (r.url().includes(`${EXPLORER_HOST}/api?module=logs`)) (r.ok() ? traffic.explorerOk++ : traffic.explorerFail++);
    if (r.url().startsWith("https://mcp.qie.digital/")) (r.ok() ? traffic.qieOk++ : traffic.qieFail++);
  });
  page.on("request", (r) => {
    if (r.url().startsWith("https://mcp.qie.digital/") && r.method() === "POST") { try { traffic.qieAsked.add(JSON.parse(r.postData()).params.arguments.address.toLowerCase()); } catch { /* ignore */ } }
  });
  if (role) {
    await page.exposeFunction("__rpc", async (method, params) => {
      const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
      if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
      return r.result;
    });
    await page.exposeFunction("__send", async (tx) => {
      const hash = await wallet(role).sendTransaction({ to: tx.to, data: tx.data, gas: tx.gas ? BigInt(tx.gas) : undefined, value: tx.value ? BigInt(tx.value) : 0n });
      sentQueue.push(hash); // recorded against a label by rec() once the interface shows the step finished
      return hash;
    });
    await page.addInitScript((a) => {
      let authorised = false;
      window.ethereum = {
        request: async ({ method, params }) => {
          if (method === "eth_requestAccounts") { authorised = true; return [a]; }
          if (method === "eth_accounts") return authorised ? [a] : [];
          if (method === "eth_chainId") return "0x7c6";
          if (method === "wallet_switchEthereumChain") return null;
          if (method === "eth_sendTransaction") return window.__send(params[0]);
          return window.__rpc(method, params ?? []);
        },
        on() {},
      };
    }, ADDR[role]);
  }
  return { ctx, page };
}
const text = (p) => p.locator("body").innerText();
const connect = (page) => page.getByRole("button", { name: /^Connect wallet$/ }).first().click();
const sentQueue = [];
async function rec(label) {
  const until = Date.now() + 120_000;
  while (!sentQueue.length) { if (Date.now() > until) throw new Error(`no transaction was signed for: ${label}`); await new Promise((r) => setTimeout(r, 300)); }
  const hash = sentQueue.shift();
  state.txs[label] = hash; save();
  log(`   tx ${label}: https://${EXPLORER_HOST}/tx/${hash}`);
}
const chainNow = async () => Number((await pub.getBlock()).timestamp);
async function waitChain(ts, why) {
  for (;;) {
    const n = await chainNow();
    if (n >= ts) return;
    log(`   waiting for chain time (${why}): ${ts - n}s left`);
    await new Promise((r) => setTimeout(r, Math.min(30_000, Math.max(2_000, (ts - n) * 1000))));
  }
}

// -------------------------------------------------------------------------------------------------- reads used to cross-check the interface
// The contract ABI is generated into helper/abi.ts (TypeScript); read the array out of the source instead of compiling it.
const read = (fn, args) => pub.readContract({ address: FOOTFALL, abi: (global.__abi ??= require_abi()), functionName: fn, args });
function require_abi() {
  const src = fs.readFileSync(path.join(__dirname, "../helper/abi.ts"), "utf8");
  const json = src.slice(src.indexOf("["), src.lastIndexOf("]") + 1);
  return JSON.parse(json);
}

(async () => {
  browser = await chromium.launch();
  state.notes.base = BASE; state.notes.startedAt = state.notes.startedAt ?? new Date().toISOString();
  const summary = async (id) => {
    const [p, e, t1, t2] = await Promise.all([read("getProgram", [id]), read("escrow", [id]), read("tierState", [id, 1]), read("tierState", [id, 2])]);
    return { activated: Number(p.activatedCount), invoices: Number(p.invoiceCount), tiers: [Number(t1), Number(t2)], escrow: e.map((x) => x.toString()) };
  };
  const dashboard = async (id, label) => {
    const { ctx, page } = await openAs(null);
    traffic.rpcLogs = 0; traffic.explorerOk = 0; traffic.explorerFail = 0;
    await page.goto(`${BASE}/program/${id}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(4000); // history arrives after the state the page first draws
    const body = await text(page);
    const h1 = (await page.locator("h1").innerText()).replace(/\s+/g, " ");
    const s = await summary(BigInt(id));
    check(`${label}: dashboard headline matches the contract (${s.activated} of 3 activated)`, new RegExp(`Activated\\s*${s.activated}\\s*of\\s*3`).test(h1), h1);
    check(`${label}: history came from the explorer index, not RPC log scans`, traffic.explorerOk >= 1 && traffic.rpcLogs === 0 && traffic.explorerFail === 0, `explorer answers=${traffic.explorerOk} rpc getLogs=${traffic.rpcLogs} failed=${traffic.explorerFail}`);
    const events = Number((/Show all (\d+) events/.exec(body) ?? [])[1] ?? (await page.locator("ol li:has(a:has-text('Transaction'))").count()));
    const links = await page.locator("ol li a:has-text('Transaction')").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    check(`${label}: every activity row links to an explorer transaction`, links.length > 0 && links.every((h) => new RegExp(`^https://${EXPLORER_HOST.replace(".", "\\.")}/tx/0x[0-9a-fA-F]{64}$`).test(h ?? "")), `rows=${links.length}`);
    await ctx.close();
    return { body, s, events };
  };

  // ============================================================== 0. preflight
  await stage("0 preflight", async () => {
    const before = {};
    for (const r of Object.keys(ADDR)) before[r] = { qie: formatUnits(await pub.getBalance({ address: ADDR[r] }), 18), qusdc: formatUnits(await qusdc(ADDR[r]), 6) };
    state.notes.balancesBefore = before;
    log("balances before:", JSON.stringify(before));
    const funder = await qusdc(ADDR.funder);
    check("preflight: the funder holds enough QUSDC for the 0.05 deposit plus the customer top-up", funder >= U("0.12"), formatUnits(funder, 6));
    const cust = await qusdc(ADDR.customer);
    if (cust < U("0.08")) { // test setup, not part of the product flow: the customer needs 5 x 0.01 for the invoices
      const hash = await wallet("funder").writeContract({ address: QUSDC, abi: erc20Abi, functionName: "transfer", args: [ADDR.customer, U("0.08") - cust], gas: 150_000n });
      await pub.waitForTransactionReceipt({ hash });
      state.txs["setup: top up the customer with QUSDC"] = hash; save();
      log(`   top-up tx https://${EXPLORER_HOST}/tx/${hash}`);
    }
    check("preflight: the customer holds at least 0.08 QUSDC", (await qusdc(ADDR.customer)) >= U("0.08"));
  });

  // ============================================================== 1. create and fund through the UI
  await stage("1 funder creates and funds the programme in the UI", async () => {
    const { ctx, page } = await openAs("funder");
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: "Fill a 30-minute rehearsal" }).click();
    check("create: the rehearsal preset is labelled as a rehearsal", await page.getByText("This is a rehearsal.").isVisible());
    // Shorten the window the preset filled in (default 9 minutes: long enough for the 2-minute interval, short enough to wait out).
    const windowMin = Number(process.env.WINDOW_MIN ?? 9);
    const endLocal = await page.evaluate((mins) => {
      const d = new Date(Date.now() + mins * 60000), p2 = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
    }, windowMin);
    await page.fill("#end", endLocal);
    state.notes.windowMinutes = windowMin;
    await page.fill("#builder", ADDR.builder);
    await page.fill("#roster", [ADDR.m1, ADDR.m2, ADDR.m3].join("\n"));
    await page.fill("#a1", "0.02");
    await page.fill("#a2", "0.03");
    await page.getByRole("checkbox").check();
    const approve = page.getByRole("button", { name: /1\. Approve/ });
    await approve.waitFor({ timeout: 30_000 });
    await approve.click();
    const create = page.getByRole("button", { name: /2\. Create and fund the programme/ }).and(page.locator(":not([disabled])"));
    await create.waitFor({ timeout: 120_000 });
    await rec("funder: approve QUSDC (create form)");
    await create.click();
    await page.getByText(/Programme #\d+ is live/).waitFor({ timeout: 120_000 });
    await rec("funder: create and fund the programme");
    const id = (await text(page)).match(/Programme #(\d+) is live/)[1];
    state.programId = id;
    const s = await summary(BigInt(id));
    state.notes.end = Number((await read("getProgram", [BigInt(id)])).terms.end);
    check("create: the programme exists on mainnet with 0.05 QUSDC escrowed", s.escrow[0] === "50000" && s.activated === 0, JSON.stringify(s));
    await ctx.close();
  });
  const ID = () => state.programId;

  // ============================================================== 2-3. first invoices and payments
  const makeInvoice = async (role, label) => {
    const { ctx, page } = await openAs(role);
    await page.goto(`${BASE}/program/${ID()}/merchant`, { waitUntil: "networkidle" });
    await connect(page);
    await page.getByRole("button", { name: "Create invoice" }).waitFor({ timeout: 60_000 });
    await page.fill("#amount", "0.01");
    await page.getByRole("button", { name: "Create invoice" }).click();
    await page.getByText(/Invoice #\d+ is ready to share/).waitFor({ timeout: 120_000 });
    await rec(`${role}: create invoice (${label})`);
    const link = (await page.locator("p.font-mono.break-all").first().innerText()).trim();
    const m = /\/pay\/(\d+)\/(\d+)$/.exec(link);
    check(`merchant ${role}: shareable payment link for programme ${ID()}`, !!m && m[1] === ID(), link.replace(/^https?:\/\/[^/]+/, ""));
    await ctx.close();
    return m[2];
  };
  const payInvoice = async (invoiceId, label) => {
    const { ctx, page } = await openAs("customer");
    await page.goto(`${BASE}/pay/${ID()}/${invoiceId}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Connect wallet to pay/ }).click();
    const allow = page.getByRole("button", { name: /1\. Allow Footfall to take 0\.01/ });
    await allow.waitFor({ timeout: 60_000 });
    await allow.click();
    const pay = page.getByRole("button", { name: /Pay 0\.01 QUSDC/ }).and(page.locator(":not([disabled])"));
    await pay.waitFor({ timeout: 120_000 });
    await rec(`customer: approve 0.01 QUSDC (${label})`);
    await pay.click();
    await page.getByText("The merchant received exactly 0.01 QUSDC").waitFor({ timeout: 120_000 });
    await rec(`customer: pay invoice ${invoiceId} (${label})`);
    check(`checkout ${label}: paid, receipt shows the transaction link`, (await page.getByRole("link", { name: /View the transaction/ }).count()) === 1);
    await ctx.close();
  };
  state.inv = state.inv ?? {};
  await stage("2 merchants create their first invoices in the UI", async () => {
    for (const r of ["m1", "m2", "m3"]) { state.inv[`${r}a`] = await makeInvoice(r, "first"); save(); }
  });
  await stage("3 the customer pays the first invoices in the UI", async () => {
    for (const r of ["m1", "m2", "m3"]) {
      const before = await qusdc(ADDR[r]);
      await payInvoice(state.inv[`${r}a`], `${r} first`);
      check(`checkout ${r}: the merchant received exactly 0.01 QUSDC`, (await qusdc(ADDR[r])) - before === 10_000n);
    }
    const m1 = await read("getMerchant", [BigInt(ID()), ADDR.m1]);
    state.notes.m1FirstPaidAt = Number(m1.firstPaidAt);
  });
  await stage("4 dashboard after the first payments", async () => {
    const d = await dashboard(ID(), "after first payments");
    check("after first payments: three wallets have a first payment and none is activated", d.s.activated === 0 && d.s.escrow[2] === "50000");
    check("after first payments: the repeat time is shown", /repeat counts from/i.test(d.body));
  });

  // ============================================================== 5-6. repeat payments after the interval
  await stage("5 wait for the repeat interval, then merchants m1 and m2 invoice again", async () => {
    await waitChain(state.notes.m1FirstPaidAt + 125, "repeat interval of m1");
    for (const r of ["m1", "m2"]) { state.inv[`${r}b`] = await makeInvoice(r, "repeat"); save(); }
  });
  await stage("6 the customer pays the repeat invoices: m1 and m2 activate", async () => {
    for (const r of ["m1", "m2"]) await payInvoice(state.inv[`${r}b`], `${r} repeat`);
    const s = await summary(BigInt(ID()));
    check("activation: two wallets are activated on-chain and tier 1 is earned", s.activated === 2 && s.tiers[0] === 1 && s.tiers[1] === 0, JSON.stringify(s));
  });
  await stage("7 dashboard after activations", async () => {
    const d = await dashboard(ID(), "after activations");
    check("after activations: tier 1 Earned, tier 2 Locked and the claim button is offered", /Tier 1\s*\n?\s*Earned/.test(d.body) && /Tier 2\s*\n?\s*Locked/.test(d.body) && /Connect a wallet to claim/.test(d.body));
    check("after activations: the activity list shows two activations and the tier earned", d.events >= 8, `events=${d.events}`);
  });

  // ============================================================== 8. claim through the UI (anyone may)
  await stage("8 anyone claims tier 1 in the UI: the builder is paid", async () => {
    const builderBefore = await qusdc(ADDR.builder);
    const { ctx, page } = await openAs("customer");
    await page.goto(`${BASE}/program/${ID()}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Connect a wallet to claim/ }).click();
    const claim = page.getByRole("button", { name: /Claim 0\.02 QUSDC for the builder/ });
    await claim.waitFor({ timeout: 60_000 });
    await claim.click();
    await page.getByText(/Confirmed on-chain/).first().waitFor({ timeout: 120_000 });
    await rec("customer: claim tier 1 for the builder");
    check("claim: the builder received exactly 0.02 QUSDC", (await qusdc(ADDR.builder)) - builderBefore === 20_000n);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 60_000 });
    check("claim: tier 1 shows Claimed", /Tier 1\s*\n?\s*Claimed/.test(await text(page)));
    await ctx.close();
  });

  // ============================================================== 9. refund after the window, through the UI
  await stage("9 after the window ends, the unmet tier 2 is refunded to the funder in the UI", async () => {
    await waitChain(state.notes.end + 6, "programme end");
    const funderBefore = await qusdc(ADDR.funder);
    const { ctx, page } = await openAs("customer");
    await page.goto(`${BASE}/program/${ID()}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Connect a wallet to refund/ }).click();
    const refund = page.getByRole("button", { name: /Refund to funder/ });
    await refund.waitFor({ timeout: 60_000 });
    await refund.click();
    await page.getByText(/Confirmed on-chain/).first().waitFor({ timeout: 120_000 });
    await rec("customer: refund tier 2 to the funder");
    check("refund: the funder received exactly 0.03 QUSDC", (await qusdc(ADDR.funder)) - funderBefore === 30_000n);
    await ctx.close();
  });

  // ============================================================== 10. final state
  await stage("10 final dashboard, accessibility and network audit", async () => {
    const d = await dashboard(ID(), "final");
    check("final: escrow is fully settled (0.02 paid to the builder, 0.03 returned, nothing left)", d.s.escrow[0] === "50000" && d.s.escrow[3] === "20000" && d.s.escrow[4] === "30000" && d.s.escrow[5] === "0", JSON.stringify(d.s.escrow));
    check("final: tier 1 Claimed and tier 2 Refunded on the dashboard", /Tier 1\s*\n?\s*Claimed/.test(d.body) && /Tier 2\s*\n?\s*Refunded/.test(d.body));
    check("final: activity lists the full history", d.events >= 10, `events=${d.events}`);
    // a phone-sized visitor sees the same programme without overflow
    const { ctx, page } = await openAs(null, { width: 375, height: 812 });
    await page.goto(`${BASE}/program/${ID()}`, { waitUntil: "networkidle" });
    await page.locator("[data-ledger-row]").first().waitFor({ timeout: 60_000 });
    check("final: no horizontal overflow at 375px on mainnet data", (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await ctx.close();
    const allowed = new Set([new URL(BASE).host, "rpc1mainnet.qie.digital", EXPLORER_HOST, "mcp.qie.digital"]); // the last only if the build looks up QIE ID names
    const extra = [...hosts].filter((h) => !allowed.has(h));
    check("network: only the app, the QIE RPC, the explorer index and (if enabled) QIE's name lookup were contacted", extra.length === 0, [...hosts].join(", "));
    const own = new Set(Object.values(ADDR).map((a) => a.toLowerCase()));
    check("QIE ID: the real lookup service answered every request, and only the test wallets' own addresses were sent to it", traffic.qieFail === 0 && [...traffic.qieAsked].every((a) => own.has(a)), `answered=${traffic.qieOk} failed=${traffic.qieFail} addresses=${traffic.qieAsked.size}`);
    check("console: no errors or page exceptions across every flow (including CSP violations)", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  });

  // ============================================================== report
  const after = {};
  for (const r of Object.keys(ADDR)) after[r] = { qie: formatUnits(await pub.getBalance({ address: ADDR[r] }), 18), qusdc: formatUnits(await qusdc(ADDR[r]), 6) };
  state.notes.balancesAfter = after;
  state.notes.finishedAt = new Date().toISOString();
  const failed = state.checks.filter((c) => !c.ok);
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify({ programId: state.programId, contract: FOOTFALL, addresses: ADDR, notes: state.notes, txs: state.txs, checks: state.checks }, null, 2) + "\n");
  console.log(`\n${state.checks.length - failed.length}/${state.checks.length} checks passed`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch(async (e) => { console.error("RUN FAILED:", String(e.stack ?? e).slice(0, 1500)); save(); try { await browser?.close(); } catch { /* ignore */ } process.exit(2); });
