/**
 * Read-only accessibility scan of the application with REAL MAINNET DATA, and a read of the escrow solvency card.
 *
 *   BASE=http://localhost:3001 node scripts/verify-mainnet-a11y.js        (a production build with the mainnet configuration)
 *   BASE=https://<deployed host> node scripts/verify-mainnet-a11y.js      (a deployment)
 *
 * axe-core (WCAG 2.0/2.1 A and AA plus best-practice rules) runs on each page once its data has loaded. Serious and critical findings fail the
 * run; every other finding is listed. Automated scans find only part of what can be wrong: this is not a claim of WCAG compliance.
 * Nothing is signed or sent and no key is needed. Behind a proxy the browser needs HTTPS_PROXY.
 */
const { chromium } = require("playwright");
const fs = require("fs");

const BASE = (process.env.BASE ?? "http://localhost:3001").replace(/\/$/, "");
const PROGRAMME = process.env.PROGRAMME ?? "3";
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js", { paths: [process.cwd(), __dirname + "/.."] }), "utf8");
const proxy = process.env.HTTPS_PROXY && !/localhost|127\.0\.0\.1/.test(BASE) ? { server: process.env.HTTPS_PROXY } : process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;

const PAGES = [
  ["landing", "/", '[data-replay="done"]'],
  ["programme explorer", "/programmes", "[data-programme]"],
  ["programme dashboard", `/program/${PROGRAMME}`, "[data-ledger-row]"],
  ["activation ledger tab", `/program/${PROGRAMME}#cohort`, "[data-wallet-row]"],
  ["milestones tab", `/program/${PROGRAMME}#milestones`, "[data-tier-row]"],
  ["integrity", `/program/${PROGRAMME}/integrity`, "[data-integrity-section]"],
  ["evidence report", `/program/${PROGRAMME}/report`, "[data-verification]"],
  ["payment receipt", `/pay/${PROGRAMME}/1`, "[data-receipt]"],
  ["merchant workspace (no wallet)", `/program/${PROGRAMME}/merchant`, "main"],
  ["simulator", "/simulator", "main"],
  ["security", "/security", "section[data-solvent]"],
  ["developer integration", "/integrate", "main"],
  ["evidence and reports", "/app/reports", "[data-reports-list]"],
  ["creation wizard", "/create", "main"],
  ["application home (no wallet)", "/app", "main"],
  ["programme not found", "/program/999999", "main"],
];

(async () => {
  const browser = await chromium.launch({ proxy });
  const results = [];
  let failed = 0;
  for (const [name, path, wait] of PAGES) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ignoreHTTPSErrors: !!proxy });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 140)); });
    try {
      await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 90000 });
      await page.locator(wait).first().waitFor({ timeout: 45000 }).catch(() => undefined);
      await page.waitForTimeout(2500);
      await page.evaluate(AXE);
      const r = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } }));
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      const minor = r.violations.filter((v) => !(v.impact === "serious" || v.impact === "critical"));
      if (bad.length || errors.length) failed++;
      results.push({ name, bad: bad.map((v) => `${v.id}(${v.nodes.length})`), minor: minor.map((v) => `${v.id}(${v.nodes.length})`), errors });
      console.log(`${bad.length || errors.length ? "FAIL" : "PASS"}  ${name}: ${bad.length ? "serious/critical " + bad.map((v) => v.id).join(",") : "no serious or critical violation"}${minor.length ? `  [other: ${minor.map((v) => v.id).join(",")}]` : ""}${errors.length ? `  console: ${errors.join(" | ")}` : ""}`);
      if (name === "security") {
        const card = page.locator("section[data-solvent]").first();
        const a = await card.evaluate((el) => ({ solvent: el.getAttribute("data-solvent"), agreement: el.getAttribute("data-agreement"), block: el.getAttribute("data-block"), holdings: el.getAttribute("data-holdings"), liabilities: el.getAttribute("data-liabilities"), surplus: el.getAttribute("data-surplus") })).catch(() => undefined);
        console.log("NOTE  escrow solvency card: " + JSON.stringify(a));
        const nodes = await page.locator("[data-rpc-nodes] [data-node]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-node")}:${e.getAttribute("data-ok")}`));
        console.log("NOTE  RPC nodes: " + nodes.join(", "));
      }
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}: ${String(e.message).split("\n")[0]}`);
    }
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${PAGES.length - failed}/${PAGES.length} pages without a serious or critical finding or a console error`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
