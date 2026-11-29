/**
 * Walks the three-minute judge path in JUDGE.md on a running copy of the app (a local build with the mainnet configuration, or a deployment)
 * and checks what the guide says each page shows. Read-only: no wallet, no key, nothing is signed or sent.
 *
 *   BASE=http://localhost:3001 node scripts/verify-judge-path.js
 *   BASE=https://<deployed host> node scripts/verify-judge-path.js
 *
 * It expects QIE Mainnet's programme #3 (and #1 on the landing page). Behind a proxy the browser needs HTTPS_PROXY.
 */
const { chromium } = require("playwright");

const BASE = (process.env.BASE ?? "http://localhost:3001").replace(/\/$/, "");
const P = process.env.PROGRAMME ?? "3";
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const text = (page) => page.locator("body").innerText();

async function open(browser, path, wait, { reduced = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: reduced ? "reduce" : "no-preference", ignoreHTTPSErrors: !!proxy });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 140)); });
  await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 90000 });
  if (wait) await page.locator(wait).first().waitFor({ timeout: 45000 }).catch(() => undefined);
  await page.waitForTimeout(2500);
  return { ctx, page, errors };
}

(async () => {
  const browser = await chromium.launch({ proxy });
  const all = [];

  // 1. the instrument on the landing page, and its what-if knob
  {
    // the knobs answer "what if" only when motion is allowed (with reduced motion the instrument shows its finished state)
    const { ctx, page, errors } = await open(browser, "/", '[data-replay="done"]', { reduced: false });
    all.push(errors);
    const body = await text(page);
    check("1 landing: the instrument shows the featured programme from the chain and labels it a rehearsal that is not traction", /Rehearsal\./.test(body) && /not traction/.test(body));
    const sliders = page.getByRole("slider");
    const n = await sliders.count();
    check("1 landing: the instrument has the repeat-interval and minimum-payment knobs", n >= 2, `${n} sliders`);
    if (n >= 1) {
      const knob = sliders.first();
      const start = await knob.getAttribute("aria-valuetext");
      const seen = [start];
      let flipped;
      for (let i = 0; i < 12; i++) {
        await knob.focus();
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(250);
        const v = await knob.getAttribute("aria-valuetext");
        const display = (await page.locator("[data-lcd]").first().innerText()).replace(/\s+/g, " "); // the instrument's own display, not any other text on the page
        const lcd = display.match(/(\d) \/ (\d) ACTIVATED/i);
        if (v !== seen[seen.length - 1]) seen.push(v);
        if (lcd && !flipped && lcd[1] !== "2" && /what if/i.test(display)) flipped = `${v}: ${lcd[0]}`;
      }
      console.log(`NOTE  interval stops seen: ${seen.join(" | ")}${flipped ? `; first stop that changes the outcome: ${flipped}` : ""}`);
      check("1 landing: turning the interval knob up labels the answer a what-if, not on chain, and the first wallet's repeat payment then misses", !!flipped && /not on chain/i.test(await page.locator("[data-lcd]").first().innerText()), flipped ?? "no change seen");
    }
    await ctx.close();
  }

  // 2. the programme
  {
    const { ctx, page, errors } = await open(browser, `/program/${P}`, "[data-ledger-row]");
    all.push(errors);
    const h1 = (await page.locator("h1").innerText()).replace(/\n/g, " ");
    check("2 programme: the scoreboard says 2 of 3 wallets activated", /Activated\s*2\s*of\s*3/.test(h1), h1);
    await page.locator("[data-tab=milestones]").click();
    await page.locator("[data-tier-row]").first().waitFor({ timeout: 20000 });
    const body = await text(page);
    check("2 programme: the milestones show one tier claimed and one refunded", /Claimed/.test(body) && /Refunded/.test(body));
    await page.locator("[data-tab=cohort]").click();
    await page.locator("[data-wallet-row]").first().waitFor({ timeout: 20000 });
    await page.locator("[data-wallet-row][data-kind=activated]").first().click().catch(() => undefined);
    await page.waitForTimeout(800);
    const links = await page.locator("a[href*='/tx/']").count();
    check("2 programme: an activated wallet shows its qualifying payments with explorer transaction links", links >= 2, `${links} transaction links`);
    await ctx.close();
  }

  // 3. the evidence report
  {
    const { ctx, page, errors } = await open(browser, `/program/${P}/report`, "[data-verification]");
    all.push(errors);
    check("3 report: the policy hash is recomputed in the browser and the outcome is match", (await page.locator("[data-verification=match]").count()) >= 1);
    const money = await page.locator("[data-money][data-exact]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-money"), e.getAttribute("data-exact")])));
    check("3 report: the six money figures are exact base units: deposited 50000, claimed 20000, refunded 30000, nothing left", JSON.stringify(money) === JSON.stringify({ deposited: "50000", earned: "0", claimed: "20000", locked: "0", refunded: "30000", remaining: "0" }), JSON.stringify(money));
    check("3 report: the export buttons are there", (await page.getByTestId("export-json").count()) === 1 && (await page.getByTestId("print-report").count()) === 1);
    await ctx.close();
  }

  // 4. integrity
  {
    const { ctx, page, errors } = await open(browser, `/program/${P}/integrity`, "[data-integrity-section]");
    all.push(errors);
    const body = await text(page);
    check("4 integrity: it reports one payer behind every qualifying payment", /DISTINCT PAYERS\s*1\b/i.test(body) || /1 distinct payer/i.test(body) || /one (distinct )?payer/i.test(body), (body.match(/DISTINCT PAYERS[^\n]*\n?[^\n]*/i) ?? [""])[0]);
    check("4 integrity: it says what it does not show, and gives no score or verdict", /What this shows, and what it does not/i.test(body) && !/fraud score|risk score|trust score/i.test(body));
    await ctx.close();
  }

  // 5. simulator
  {
    const { ctx, page, errors } = await open(browser, "/simulator", "main");
    all.push(errors);
    await page.locator("[data-simulator-output] [data-exposure]").waitFor({ timeout: 20000 });
    const ratios = async () => (await page.locator("[data-exposure-row] .heading").allInnerTexts()).join(" | ");
    const before = await ratios();
    await page.getByTestId("sim-min").fill("5");
    await page.waitForTimeout(600);
    const after = await ratios();
    check("5 simulator: the original scenario shows ratios of 2.5, 6.25 and 10 times, and a minimum of 5 divides every one by ten", before === "2.5 × | 6.25 × | 10 ×" && after === "0.25 × | 0.63 × | 1 ×", `${before}  ->  ${after}`);
    await ctx.close();
  }

  // 6. security
  {
    const { ctx, page, errors } = await open(browser, "/security", "section[data-solvent]");
    all.push(errors);
    const nodes = await page.locator("[data-rpc-nodes] [data-node]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-node")}:${e.getAttribute("data-ok")}`));
    check("6 security: three QIE nodes are listed and answering", nodes.length === 3 && nodes.every((n) => n.endsWith(":yes")), nodes.join(", "));
    const card = await page.locator("section[data-solvent]").first().evaluate((el) => ({ solvent: el.getAttribute("data-solvent"), agreement: el.getAttribute("data-agreement"), holdings: el.getAttribute("data-holdings"), liabilities: el.getAttribute("data-liabilities") }));
    check("6 security: the escrow card has a verdict and says whether the nodes agreed", card.solvent === "yes" && !!card.agreement, JSON.stringify(card));
    check("6 security: the live configuration check passes all five of its checks", (await page.locator("[data-netcheck] [data-check][data-ok=yes]").count()) === 5, `${await page.locator("[data-netcheck] [data-check][data-ok=yes]").count()} of 5`);
    await ctx.close();
  }

  // 7. the receipt
  {
    const { ctx, page, errors } = await open(browser, `/pay/${P}/1`, "[data-receipt]");
    all.push(errors);
    check("7 receipt: a paid receipt with its real transaction link", (await page.locator("[data-receipt]").count()) >= 1 && (await page.locator("a[href*='/tx/0x']").count()) >= 1);
    await ctx.close();
  }

  await browser.close();
  const flat = all.flat();
  check("no console errors or page exceptions across the walk", flat.length === 0, flat.slice(0, 3).join(" | "));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
