/**
 * Read-only verification of the web UI against QIE MAINNET: the UI must show exactly what the chain says about
 * the deployed contract's programme #1 (the rehearsal), link to the real transactions, and contact only the RPC, the
 * explorer index and QIE's name lookup. Read-only: needs no key and spends nothing.
 * Needs the app running with mainnet configuration (see docs/archive/design/TEST_REPORT.md) on BASE (default :3001), or a deployed
 * copy built with web/.env.example: BASE=https://<deployed host> (see docs/DEPLOYMENT.md).
 * Usage: OUT=dir node scripts/verify-mainnet-ui.js
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { createPublicClient, http, formatUnits } = require("viem");
const BASE = process.env.BASE ?? "http://localhost:3001";
const OUT = process.env.OUT || "/tmp/mainnet-ui";
fs.mkdirSync(OUT, { recursive: true });
const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "../deployments/qie-1990.json"), "utf8"));
const pilot = JSON.parse(fs.readFileSync(path.join(__dirname, "../deployments/pilot-qie-1990.json"), "utf8"));
const abi = JSON.parse(fs.readFileSync(path.join(__dirname, "../artifacts/contracts/Footfall.sol/Footfall.json"), "utf8")).abi;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };

(async () => {
  // ---- independent read of the chain (not through the UI's code path)
  const client = createPublicClient({ transport: http("https://rpc1mainnet.qie.digital") });
  const addr = dep.address;
  const id = BigInt(pilot.programId);
  const [program, esc, t1, t2] = await Promise.all([
    client.readContract({ address: addr, abi, functionName: "getProgram", args: [id] }),
    client.readContract({ address: addr, abi, functionName: "escrow", args: [id] }),
    client.readContract({ address: addr, abi, functionName: "tierState", args: [id, 1] }),
    client.readContract({ address: addr, abi, functionName: "tierState", args: [id, 2] }),
  ]);
  const chain = { activated: Number(program.activatedCount), roster: Number(program.rosterSize), claimed: formatUnits(esc[3], 6), refunded: formatUnits(esc[4], 6), t1: Number(t1), t2: Number(t2), hash: program.policyHash };
  console.log("chain says:", JSON.stringify(chain));
  // The programme's own events, selected by the indexed programme id (the contract now also holds later programmes), without
  // InvoiceCreated, which the activity list deliberately leaves out. All of programme #1 happened within 10,000 blocks of deployment.
  const head = await client.getBlockNumber({ cacheTime: 0 });
  const windowEnd = BigInt(dep.deployBlock) + 9_999n < head ? BigInt(dep.deployBlock) + 9_999n : head; // QIE's RPC returns nothing if toBlock is past the head
  let eventCount = 0;
  for (const name of ["ProgramCreated", "InvoicePaid", "MerchantActivated", "TierEarned", "Claimed", "Refunded"]) {
    const event = abi.find((x) => x.type === "event" && x.name === name);
    eventCount += (await client.getLogs({ address: addr, event, args: { programId: id }, fromBlock: BigInt(dep.deployBlock), toBlock: windowEnd })).length;
  }

  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  const errors = [], hosts = new Set(), hrefs = new Set();
  async function page(vp) {
    const ctx = await browser.newContext({ viewport: vp, ignoreHTTPSErrors: !!proxy, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
    p.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch {} });
    return { ctx, p };
  }

  // ---- landing: featured programme comes from mainnet
  {
    const { ctx, p } = await page({ width: 1280, height: 900 });
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.locator('[data-replay="done"]').waitFor({ timeout: 90000 }); // the stage replays the programme once, then holds the chain's state
    await p.waitForTimeout(1500);
    const t = await p.locator("body").innerText();
    check("mainnet landing: heading names QIE Mainnet and programme #1", /Programme #1 on QIE Mainnet/.test(t));
    check("mainnet landing: summary matches the chain (tier 1 claimed 0.2 QUSDC, tier 2 refunded 0.3 QUSDC)", /Tier 1 claimed \(0\.2\sQUSDC\)/.test(t) && /tier 2 refunded \(0\.3\sQUSDC\)/.test(t), t.match(/\d of \d enrolled wallets activated[^\n]*/)?.[0]);
    check("mainnet landing: every enrolled wallet is shown", (await p.locator("[data-replay] [data-stage-row]").count()) === Math.min(chain.roster, 5));
    check("mainnet landing: rehearsal is labelled", /Rehearsal\./.test(t) && /not traction/.test(t));
    await p.screenshot({ path: `${OUT}/mainnet-landing.png`, fullPage: true });
    await ctx.close();
  }
  // ---- programme #1 dashboard
  {
    const { ctx, p } = await page({ width: 1280, height: 900 });
    await p.goto(`${BASE}/program/1`, { waitUntil: "networkidle" });
    await p.locator("[data-ledger-row]").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(1500);
    const t = await p.locator("body").innerText();
    check("mainnet programme: headline equals the chain's activated count", new RegExp(`Activated\\s*${chain.activated}\\s*of\\s*${chain.roster}`).test((await p.locator("h1").innerText()).replace(/\n/g, " ")));
    // The dashboard has tabs: the tiers are on Milestones, the policy hash on Policy and the event list on Activity. Each tab's code is fetched when it is chosen.
    await p.locator("[data-tab=milestones]").click();
    await p.locator("[data-tier-row]").first().waitFor({ timeout: 30000 });
    const tiers = await p.locator("body").innerText();
    check("mainnet programme: tier states match the chain (Claimed, Refunded)", /Tier 1\s*\n?\s*Claimed/i.test(tiers) && /Tier 2\s*\n?\s*Refunded/i.test(tiers) && chain.t1 === 2 && chain.t2 === 3);
    await p.locator("[data-tab=overview]").click();
    check("mainnet programme: escrow shows the chain's claimed and refunded amounts", t.replace(/ /g, " ").includes(`Paid to builder\n${chain.claimed}`) && t.includes(`Refunded to funder\n${chain.refunded}`), `chain claimed=${chain.claimed} refunded=${chain.refunded}`);
    await p.locator("[data-tab=policy]").click();
    await p.locator("[data-policy-hash]").waitFor({ timeout: 30000 });
    check("mainnet programme: policy hash equals the chain's, and the page recomputed it as a match", (await p.locator("[data-policy-hash]").innerText()).trim().toLowerCase() === chain.hash.toLowerCase() && (await p.locator("[data-policy-check=match]").count()) === 1);
    await p.locator("[data-tab=activity]").click();
    await p.locator("ol li").first().waitFor({ timeout: 30000 });
    const showAll = await p.getByRole("button", { name: /Show all \d+ events/ }).innerText().catch(() => "");
    const n = Number(showAll.match(/\d+/)?.[0] ?? (await p.locator("ol li").count()));
    check("mainnet programme: activity lists every payment, activation, tier, claim and refund the contract emitted for it", n === eventCount, `ui=${n} chain=${eventCount}`);
    if (showAll) await p.getByRole("button", { name: /Show all/ }).click();
    for (const h of await p.locator("a[href*='/tx/']").evaluateAll((as) => as.map((a) => a.href))) hrefs.add(h);
    const need = { createProgram: pilot.createTx, "pay1-m1": pilot.txs["pay1-m1"], "pay1-m2": pilot.txs["pay1-m2"], "pay2-m1": pilot.txs["pay2-m1"], "pay2-m2": pilot.txs["pay2-m2"], claim: pilot.txs["claim-tier1"], refund: pilot.txs["refund-tier2"] };
    const missing = Object.entries(need).filter(([, h]) => ![...hrefs].some((x) => x.toLowerCase().endsWith(h.toLowerCase()))).map(([k]) => k);
    check("mainnet programme: every settlement transaction is linked to the explorer", missing.length === 0, missing.join(",") || `${Object.keys(need).length}/${Object.keys(need).length}`);
    check("mainnet programme: links point at the QIE explorer", [...hrefs].every((h) => h.startsWith("https://mainnet.qie.digital/tx/")));
    await p.locator("[data-tab=overview]").click();
    await p.locator("[data-ledger-row]").first().click();
    await p.getByText("Payment 2 · activation").waitFor({ timeout: 10000 });
    check("mainnet evidence: the first activated wallet shows both qualifying receipts", (await p.getByRole("link", { name: /View transaction/ }).count()) >= 2);
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${OUT}/mainnet-programme.png`, fullPage: true });
    await ctx.close();
  }
  // ---- checkout for invoice 1 (already paid): receipt links to the real payment
  {
    const { ctx, p } = await page({ width: 390, height: 844 });
    await p.goto(`${BASE}/pay/1/1`, { waitUntil: "networkidle" });
    await p.getByText("View the transaction").waitFor({ timeout: 60000 });
    const href = await p.getByRole("link", { name: /View the transaction/ }).getAttribute("href");
    check("mainnet checkout: paid invoice #1 links to the real payment transaction", href?.toLowerCase().endsWith(pilot.txs["pay1-m1"].toLowerCase()), href);
    check("mainnet checkout: amount is 0.01 QUSDC", /0\.01/.test(await p.locator("body").innerText()));
    await p.screenshot({ path: `${OUT}/mainnet-checkout-paid-mobile.png`, fullPage: true });
    await ctx.close();
  }
  await browser.close();
  const appHost = new URL(BASE).host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); // the local server, or a deployed host when BASE points at one
  const nonLocal = [...hosts].filter((h) => !new RegExp(`^(${appHost}|rpc[0-9]mainnet\\.qie\\.digital|mainnet\\.qie\\.digital|mcp\\.qie\\.digital)$`).test(h));
  check("mainnet: the browser contacted only the app, QIE's own RPC nodes, the explorer index and (if enabled) QIE's name lookup", nonLocal.length === 0, `hosts=${[...hosts].join(",")}`);
  check("mainnet: no console errors or page exceptions", errors.length === 0, errors.slice(0, 3).join(" | "));
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, "mainnet-ui-report.json"), JSON.stringify({ chain, eventCount, results }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ""}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
