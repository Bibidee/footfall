/**
 * Read-only checks of a DEPLOYED copy of the web app. Needs no key and spends nothing.
 *
 *   BASE=https://<deployed host> OUT=dir node scripts/verify-live.js
 *
 * It covers what only a deployment can get wrong: the host's response headers on every kind of route (static page,
 * server-rendered route, asset, 404), the Content-Security-Policy as enforced by a real browser on the deployed origin,
 * caching of build assets, bad input on the server-rendered routes, no cookies or browser storage, no horizontal
 * overflow on a phone, the hosts the browser contacts, and page timing as seen from where this runs. What the pages say
 * about the chain is checked by scripts/verify-mainnet-ui.js, which takes the same BASE.
 * Expects the mainnet build configuration of web/.env.example (the policy is derived from it at build time).
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = (process.env.BASE ?? "").replace(/\/+$/, "");
if (!/^https:\/\/[^/]+$/.test(BASE)) { console.error("BASE must be the https origin of the deployed app, for example https://example.vercel.app"); process.exit(2); }
const OUT = process.env.OUT || "/tmp/live-check";
fs.mkdirSync(OUT, { recursive: true });
const APP_HOST = new URL(BASE).host;
// The other QIE nodes the build may read from when the first does not answer (web/lib/config.ts); every one is named in the policy.
// Verifying a deployment built before the fallbacks existed: EXPECT_RPC_FALLBACKS="" node scripts/verify-live.js
const RPC_FALLBACKS = (process.env.EXPECT_RPC_FALLBACKS ?? "rpc5mainnet.qie.digital,rpc2mainnet.qie.digital").split(",").map((h) => h.trim()).filter(Boolean);
const CHAIN_HOSTS = ["rpc1mainnet.qie.digital", ...RPC_FALLBACKS, "mainnet.qie.digital", "mcp.qie.digital"];
const EXPECT_CONNECT = ["'self'", ...CHAIN_HOSTS.map((h) => `https://${h}`)];

const results = [], notes = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const note = (name, detail) => { notes.push({ name, detail }); console.log(`NOTE  ${name}  ${detail}`); };

// ---- header policy: what the deployed host must send on every route
const parseCsp = (s) => Object.fromEntries(s.split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const [name, ...v] = d.split(/\s+/); return [name, v]; }));
const sameSet = (a, b) => a.length === b.length && [...a].sort().join(" ") === [...b].sort().join(" ");
function headerProblems(h) {
  const p = [];
  const csp = parseCsp(h["content-security-policy"] ?? "");
  if (!sameSet(csp["connect-src"] ?? [], EXPECT_CONNECT)) p.push(`connect-src is "${(csp["connect-src"] ?? ["missing"]).join(" ")}"`);
  if (!sameSet(csp["default-src"] ?? [], ["'self'"])) p.push("default-src is not 'self'");
  if ((csp["script-src"] ?? []).some((v) => v === "'unsafe-eval'" || v === "*" || /^(https?:|\/\/)/.test(v))) p.push("script-src allows eval, a wildcard or a foreign host");
  for (const [d, v] of [["frame-ancestors", "'none'"], ["object-src", "'none'"], ["base-uri", "'self'"], ["form-action", "'self'"]]) if (!sameSet(csp[d] ?? [], [v])) p.push(`${d} is not ${v}`);
  if (!("upgrade-insecure-requests" in csp)) p.push("no upgrade-insecure-requests");
  if (h["x-content-type-options"] !== "nosniff") p.push("no nosniff");
  if (h["x-frame-options"] !== "DENY") p.push("x-frame-options is not DENY");
  if (h["referrer-policy"] !== "strict-origin-when-cross-origin") p.push("referrer-policy differs");
  for (const f of ["camera", "microphone", "geolocation", "payment", "usb", "serial"]) if (!(h["permissions-policy"] ?? "").includes(`${f}=()`)) p.push(`permissions-policy does not deny ${f}`);
  if (h["cross-origin-opener-policy"] !== "same-origin") p.push("cross-origin-opener-policy is not same-origin");
  const hsts = h["strict-transport-security"] ?? "";
  if (!(Number(hsts.match(/max-age=(\d+)/)?.[1] ?? 0) >= 31536000 && /includeSubDomains/i.test(hsts))) p.push(`hsts is "${hsts}"`);
  if (h["x-powered-by"]) p.push("x-powered-by is sent");
  return p;
}

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  const browser = await chromium.launch({ proxy });
  const errors = [], hydration = [], hosts = new Set(), failedRequests = [];
  let loads = 0;
  // A hydration error means React threw away the HTML the server sent and rendered the page again in the browser. Before the two Suspense
  // boundaries (docs/KNOWN_LIMITS.md) it happened on about 1 to 3% of loads; with them none did in 1,650 test loads. It is counted apart
  // from other errors so the report says which kind it was, and any occurrence fails the console check below.
  const HYDRATION = /Minified React error #(418|419|423|425)\b|Hydration failed|hydrated but some attributes|didn't match the client/i;
  async function open(vp = { width: 1280, height: 900 }) {
    const ctx = await browser.newContext({ viewport: vp, ignoreHTTPSErrors: !!proxy, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => (HYDRATION.test(e.message) ? hydration : errors).push("pageerror: " + e.message));
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) loads++; });
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const url = m.location()?.url ?? "";
      if (/\/no-such-page$/.test(url)) return; // the deliberate request for a route that does not exist (section 1 and 5)
      (HYDRATION.test(m.text()) ? hydration : errors).push(`console: ${m.text()}${url ? " @ " + url : ""}`);
    });
    page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch {} });
    page.on("requestfailed", (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ""}`));
    return { ctx, page };
  }

  // ============================================================ 1. headers, status and timing on every kind of route (read by the browser itself)
  const { ctx: c1, page: p1 } = await open();
  const navRes = await p1.goto(BASE + "/", { waitUntil: "networkidle" });
  check("deployment: the landing page answers 200 to an anonymous browser (no login wall)", navRes.status() === 200, `HTTP ${navRes.status()} at ${p1.url()}`);
  check("deployment: served over HTTPS from the expected host", p1.url().startsWith(BASE + "/"), p1.url());
  const routes = [
    ["/", 200, "static page"], ["/create", 200, "static page"], ["/integrate", 200, "static page"],
    ["/program/1", 200, "server-rendered route"], ["/program/1/merchant", 200, "server-rendered route"], ["/pay/1/1", 200, "server-rendered route"],
    ["/icon.svg", 200, "asset"], ["/no-such-page", 404, "unknown route"],
  ];
  const fetched = await p1.evaluate(async (list) => {
    const out = [];
    for (const [route] of list) {
      const times = [];
      let last;
      for (let i = 0; i < 2; i++) { // first and second request: a cold start, if there is one, shows in the difference
        const t0 = performance.now();
        const res = await fetch(route, { cache: "no-store", redirect: "manual" });
        const body = await res.arrayBuffer();
        times.push(Math.round(performance.now() - t0));
        last = { status: res.status, headers: Object.fromEntries(res.headers.entries()), bytes: body.byteLength };
      }
      out.push({ route, ...last, times });
    }
    return out;
  }, routes);
  for (const r of fetched) {
    const [, want, kind] = routes.find((x) => x[0] === r.route);
    const problems = headerProblems(r.headers);
    if (r.status !== want) problems.unshift(`status ${r.status}, expected ${want}`);
    check(`headers: ${r.route} (${kind}) is ${want} with the full security-header set`, problems.length === 0, problems.join("; ") || `${r.bytes} bytes, ${r.times[0]} ms then ${r.times[1]} ms`);
  }
  note("timing: whole-response time for each route, first then second request, from this sandbox to the host (ms)", fetched.map((r) => `${r.route}=${r.times[0]}/${r.times[1]}`).join("  "));
  note("platform: cache and render headers", fetched.map((r) => `${r.route}: ${r.headers["x-vercel-cache"] ?? "-"}, ${r.headers["x-matched-path"] ?? "-"}`).join(" | "));

  // ============================================================ 2. caching of build assets and the page itself
  const assets = await p1.evaluate(() => ({
    script: document.querySelector('script[src*="/_next/static/"]')?.src ?? "",
    font: performance.getEntriesByType("resource").map((e) => e.name).find((n) => /\.woff2(\?|$)/.test(n)) ?? "",
  }));
  const asset = async (url) => p1.evaluate(async (u) => { const r = await fetch(u, { redirect: "manual" }); await r.arrayBuffer(); return { status: r.status, cc: r.headers.get("cache-control") ?? "", type: r.headers.get("content-type") ?? "" }; }, url);
  if (assets.script) { const a = await asset(assets.script); check("caching: build JavaScript is immutable for a year and served from this origin", a.status === 200 && /immutable/.test(a.cc) && /max-age=31536000/.test(a.cc) && assets.script.startsWith(BASE + "/"), `${a.cc} (${a.type})`); } else check("caching: a build script was found on the page", false);
  if (assets.font) { const a = await asset(assets.font); check("fonts: self-hosted woff2 from this origin, immutable", a.status === 200 && /font\/woff2|application\/font-woff2/.test(a.type) && /immutable/.test(a.cc) && assets.font.startsWith(BASE + "/"), `${a.type}; ${a.cc}`); } else check("fonts: a font file was requested by the page", false);
  const html = fetched.find((r) => r.route === "/");
  check("caching: the page itself revalidates, so a new deployment is seen at once", /must-revalidate|no-cache|max-age=0/.test(html.headers["cache-control"] ?? ""), html.headers["cache-control"]);

  // ============================================================ 3. CSP enforced by the browser on the deployed origin
  {
    const csp = html.headers["content-security-policy"];
    const before = errors.length, failedBefore = failedRequests.length;
    const conn = await p1.evaluate(() => new Promise((resolve) => {
      document.addEventListener("securitypolicyviolation", (e) => resolve(`${e.violatedDirective}:${e.blockedURI}`), { once: true });
      fetch("https://example.com/", { mode: "no-cors" }).catch(() => {});
      setTimeout(() => resolve("none"), 3000);
    }));
    check("csp: a connection to an origin the policy does not name is refused by the policy itself", /^connect-src/.test(conn), conn);
    await p1.route(`${BASE}/__csp-test`, (route) => route.fulfill({
      status: 200, contentType: "text/html", headers: { "content-security-policy": csp },
      body: `<!doctype html><title>t</title><script>window.__v = [];
        document.addEventListener("securitypolicyviolation", function (e) { window.__v.push(e.violatedDirective + ":" + e.blockedURI); });
        try { eval("1+1"); window.__eval = "ran"; } catch (e) { window.__eval = "blocked"; }</script>
        <script src="https://example.com/evil.js"></script>`,
    }));
    await p1.goto(`${BASE}/__csp-test`, { waitUntil: "load" });
    const t1 = await p1.evaluate(() => ({ eval: window.__eval, v: window.__v }));
    check("csp: eval is refused under the policy the host sends", t1.eval === "blocked" && t1.v.some((x) => /^script-src/.test(x) && /eval/.test(x)), JSON.stringify(t1.v));
    check("csp: a script from another origin is refused under the policy the host sends", t1.v.some((x) => /^script-src(-elem)?:https:\/\/example\.com/.test(x)), JSON.stringify(t1.v));
    await p1.route(`${BASE}/__frame-test`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>f</title><iframe id="f" src="${BASE}/" width="600" height="400"></iframe>` }));
    await p1.goto(`${BASE}/__frame-test`, { waitUntil: "load" });
    await p1.waitForTimeout(2500);
    const framed = p1.frames().find((f) => f !== p1.mainFrame());
    check("csp: the deployed app refuses to be shown inside another page's frame", !framed || !/^http/.test(framed.url()) || framed.url().startsWith("chrome-error"), framed ? framed.url() : "no frame");
    errors.splice(before); // the refusals are the point of these checks, not page errors
    failedRequests.splice(failedBefore); // likewise the requests the policy and the frame rules refused
    hosts.delete("example.com"); // only ever the target of requests the policy refused above
  }

  // ============================================================ 4. privacy claims on the deployment: no cookies, no browser storage
  {
    await p1.goto(`${BASE}/program/1`, { waitUntil: "networkidle" });
    await p1.locator("[data-ledger-row]").first().waitFor({ timeout: 60000 });
    const st = await p1.evaluate(() => ({ cookie: document.cookie, local: localStorage.length, session: sessionStorage.length, sw: "serviceWorker" in navigator ? null : "n/a" }));
    const sw = await p1.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0);
    check("privacy: no cookies, no local or session storage, no service worker after a programme page", st.cookie === "" && st.local === 0 && st.session === 0 && sw === 0 && (await c1.cookies()).length === 0, JSON.stringify({ ...st, sw, jar: (await c1.cookies()).length }));
  }
  await c1.close();

  // ============================================================ 5. bad input on the server-rendered routes
  {
    const { ctx, page } = await open();
    await page.goto(`${BASE}/program/abc`, { waitUntil: "networkidle" });
    await page.getByText(/Programme abc does not exist/).first().waitFor({ timeout: 30000 });
    check("input: /program/abc says the programme does not exist and why", /A programme ID is a whole number/.test(await page.locator("body").innerText()));
    await page.goto(`${BASE}/program/99999999`, { waitUntil: "networkidle" });
    await page.getByText(/Programme 99999999 does not exist/).first().waitFor({ timeout: 60000 });
    check("input: an id the contract does not know (read from mainnet) says \"No programme has this ID\"", /No programme has this ID/.test(await page.locator("body").innerText()));
    await page.goto(`${BASE}/pay/x/y`, { waitUntil: "networkidle" });
    await page.getByText(/This payment link is not valid/).first().waitFor({ timeout: 30000 });
    check("input: a malformed payment link is refused in plain words", true);
    const nf = await page.goto(`${BASE}/no-such-page`, { waitUntil: "networkidle" });
    check("input: an unknown address returns the app's own 404 page", nf.status() === 404 && /No such page/.test(await page.locator("body").innerText()), `HTTP ${nf.status()}`);
    await ctx.close();
  }

  // ============================================================ 6. a phone: no horizontal scrolling, and timing as a browser sees it
  {
    const { ctx, page } = await open({ width: 390, height: 844 });
    const waits = {
      // On a phone the instrument starts when it scrolls into view, so bring it into view first (the check is still that the replay finishes).
      "/": async () => { await page.locator("[data-replay]").first().scrollIntoViewIfNeeded(); await page.locator('[data-replay="done"]').waitFor({ timeout: 90000 }); },
      "/create": () => page.getByRole("heading").first().waitFor(),
      "/integrate": () => page.getByRole("heading").first().waitFor(),
      "/program/1": () => page.locator("[data-ledger-row]").first().waitFor({ timeout: 60000 }),
      "/program/1/merchant": () => page.getByRole("heading").first().waitFor(),
      "/pay/1/1": () => page.getByText("View the transaction").waitFor({ timeout: 60000 }),
    };
    const wide = [];
    const timing = [];
    for (const [route, wait] of Object.entries(waits)) {
      await page.goto(BASE + route, { waitUntil: "networkidle" });
      await wait();
      await page.waitForTimeout(800);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 0) wide.push(`${route} +${over}px`);
      const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; });
      timing.push(`${route}: ttfb ${nav.ttfb}, dcl ${nav.dcl}, load ${nav.load}`);
    }
    check("phone (390 px): none of the six pages scrolls sideways", wide.length === 0, wide.join(", ") || "6/6");
    note("timing: navigation timing at 390 px from this sandbox (ms, mainnet data included)", timing.join(" | "));
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator("[data-replay]").first().scrollIntoViewIfNeeded(); // the instrument starts when it is in view
    await page.locator('[data-replay="done"]').waitFor({ timeout: 90000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/live-landing-phone.png`, fullPage: true });
    await ctx.close();
  }

  await browser.close();
  const outside = [...hosts].filter((h) => h !== APP_HOST && !CHAIN_HOSTS.includes(h));
  check("network: the browser contacted only the app and the three QIE origins", outside.length === 0, `hosts=${[...hosts].join(",")}`);
  check("network: no request failed", failedRequests.length === 0, failedRequests.slice(0, 3).join(" | "));
  check("console: no errors or page exceptions across every visit, and React never fell back to client rendering",
    errors.length === 0 && hydration.length === 0,
    errors.slice(0, 3).join(" | ") || `${hydration.length} React hydration fallback(s) in ${loads} page loads${hydration.length ? ": " + hydration.slice(0, 2).join(" | ") : ""}`);
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, "live-report.json"), JSON.stringify({ base: BASE, at: new Date().toISOString(), results, notes }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} FAILED` : ""}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
