/**
 * Responsive and state check across the six widths the design is built for (360, 390, 768, 1024, 1440, 1920), against a seeded local chain
 * (scripts/dev-seeded.sh). For every route: no horizontal overflow, no console errors, and the page's main landmark is present. With
 * SHOTS=dir it also writes a full-page screenshot per route and width.
 * Usage: SEED=/tmp/seed-ui.json [SHOTS=dir] [WIDTHS=360,390] node scripts/responsive-check.js
 */
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE ?? "http://localhost:3000";
const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
const WIDTHS = (process.env.WIDTHS ?? "360,390,768,1024,1440,1920").split(",").map(Number);
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const a = (n) => `0x${n.toString(16).padStart(40, "0")}`;

const ROUTES = [
  ["landing", "/"],
  ["workspace", "/app"],
  ["my-programmes", "/app/programmes"],
  ["merchant-hub", "/app/merchant"],
  ["explorer", "/programmes"],
  ["programme-overview", `/program/${seed.pilotId}`],
  ["programme-milestones", `/program/${seed.pilotId}#milestones`],
  ["programme-cohort", `/program/${seed.pilotId}#cohort`],
  ["programme-activity", `/program/${seed.pilotId}#activity`],
  ["programme-integrity", `/program/${seed.pilotId}#integrity`],
  ["programme-policy", `/program/${seed.pilotId}#policy`],
  ["programme-reports", `/program/${seed.pilotId}#reports`],
  ["programme-stress-cohort", `/program/${seed.stressId}#cohort`],
  ["merchant-workspace", `/program/${seed.pilotId}/merchant`],
  ["checkout", `/pay/${seed.pilotId}/${seed.unpaidInvoice}`],
  ["programme-evidence-report", `/program/${seed.pilotId}/report`],
  ["programme-evidence-report-stress", `/program/${seed.stressId}/report`],
  ["evidence-and-reports", "/app/reports"],
  ["simulator", "/simulator"],
  ["consent-link-invalid", "/consent"],
  ["integrate", "/integrate"],
  ["security", "/security"],
  ["not-found", "/no-such-page"],
  ["programme-missing", "/program/999999"],
];

(async () => {
  const browser = await chromium.launch();
  for (const width of WIDTHS) {
    const height = width < 600 ? 780 : 900;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error" && !/status of 404|ERR_CONNECTION_REFUSED/.test(m.text())) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    for (const [name, path] of ROUTES) {
      errors.length = 0;
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      if (path.includes("#")) { await page.waitForTimeout(300); }
      await page.locator("main#main, main").first().waitFor({ timeout: 20000 });
      if (/\/report$/.test(path)) await page.locator("[data-evidence]").waitFor({ timeout: 30000 }); // measure the report, not its loading skeleton
      if (path === "/app/reports") await page.locator("[data-reports-list]").waitFor({ timeout: 30000 });
      await page.waitForTimeout(path.startsWith("/program/") || path.startsWith("/pay") ? 1800 : 700);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${width}px ${name}: no horizontal overflow`, over <= 0, over > 0 ? `overflow ${over}px` : "");
      check(`${width}px ${name}: no console errors`, errors.length === 0, errors.slice(0, 2).join(" | "));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
    }
    // The creation wizard, stage by stage, with a valid draft
    errors.length = 0;
    await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
    const stages = ["details"];
    await page.getByTestId("builder").fill(a(0x2222));
    await page.getByTestId("next").click();
    await page.getByTestId("roster-bulk").fill([a(0xa1), a(0xa2), a(0xa3), a(0xa4), a(0xa5), a(0xa6), "0x123"].join("\n"));
    await page.getByRole("button", { name: "Add the list" }).click();
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/wizard-2-cohort-${width}.png`, fullPage: true });
    check(`${width}px wizard cohort (with a problem line): no horizontal overflow`, (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await page.getByRole("button", { name: "Remove line 7" }).click();
    for (const [i, s] of ["conditions", "milestones", "review"].entries()) {
      await page.getByTestId("next").click();
      await page.waitForTimeout(500);
      stages.push(s);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${width}px wizard ${s}: no horizontal overflow`, over <= 0, over > 0 ? `overflow ${over}px` : "");
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/wizard-${i + 3}-${s}-${width}.png`, fullPage: true });
    }
    check(`${width}px wizard: no console errors`, errors.length === 0, errors.slice(0, 2).join(" | "));
    await ctx.close();
  }
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ""}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
