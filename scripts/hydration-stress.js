/**
 * Does React ever fall back to client rendering because script files arrive unevenly? Read-only: needs no key and spends nothing.
 *
 *   BASE=https://<host> ROUTE=/ N=200 node scripts/hydration-stress.js        (locally: BASE=http://localhost:3000)
 *   optional: JITTER=900 (ms), WHAT='/_next/static/.*\.js' (which files are delayed), ALLOW=0 (loads allowed to fail)
 *
 * Loads ROUTE N times in fresh browser contexts. Every script file is delayed by a random 0..JITTER ms, which is what an uneven network
 * does to a page's JavaScript chunks. Requests to other origins (the chain, the explorer, the name service) are held back so they cannot
 * change the page. A load fails if React reports a hydration error, which means it threw away the server's HTML and rendered everything
 * again in the browser. Takes about three seconds per load.
 *
 * Measured on 28 Nov 2026 (Next 15.5.29): before the two Suspense boundaries were added, about 1 load in 100 failed on every route (3 of
 * 400 on a local production build, 1 to 2 of 100 on the deployed site); none failed on a local build without the delays, and none in a
 * bare-minimum Next app. Delaying only stylesheets or only fonts never triggered it. React recovers, so nothing broke for a visitor, but
 * the page was built twice. With the boundaries none of 1,650 local loads failed. The cause, the fix and what it costs are in
 * docs/KNOWN_LIMITS.md.
 */
const { chromium } = require("playwright");

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/+$/, "");
const ROUTE = process.env.ROUTE ?? "/";
const N = Number(process.env.N ?? 100);
const JITTER = Number(process.env.JITTER ?? 900);
const WHAT = new RegExp(process.env.WHAT ?? "/_next/static/.*\\.js");
const ALLOW = Number(process.env.ALLOW ?? 0);
const HYDRATION = /Minified React error #(418|419|423|425)\b|Hydration failed|hydrated but some attributes|didn't match the client/i;

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  const origin = new URL(BASE).origin;
  let bad = 0;
  for (let i = 0; i < N; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: !!proxy });
    const page = await ctx.newPage();
    let hit = false;
    page.on("pageerror", (e) => { if (HYDRATION.test(e.message)) hit = true; });
    page.on("console", (m) => { if (m.type() === "error" && HYDRATION.test(m.text())) hit = true; });
    await page.route((u) => u.origin !== origin, () => {}); // never answered: the page stays as the server sent it
    await page.route((u) => u.origin === origin && WHAT.test(u.pathname), async (r) => { await new Promise((ok) => setTimeout(ok, Math.random() * JITTER)); await r.continue(); });
    await page.goto(BASE + ROUTE, { waitUntil: "load" });
    await page.waitForTimeout(1200);
    if (hit) bad++;
    await ctx.close();
  }
  await browser.close();
  console.log(`${BASE}${ROUTE}: ${bad} of ${N} loads fell back to client rendering (script files delayed by up to ${JITTER} ms)`);
  process.exit(bad > ALLOW ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
