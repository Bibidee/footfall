/**
 * Frontend performance check against a PRODUCTION build (next build && next start): LCP, CLS, FCP, long-task
 * time (a TBT proxy), JS bytes, request count and DOM size, desktop and a throttled phone profile (CPU 4x).
 * Usage: SEED=seed.json node scripts/perf-ui.js
 */
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE ?? "http://localhost:3000";
const seed = JSON.parse(fs.readFileSync(process.env.SEED, "utf8"));
const PAGES = [["landing", "/"], ["programme", `/program/${seed.pilotId}`], ["create", "/create"], ["checkout", `/pay/${seed.pilotId}/1`], ["integrate", "/integrate"], ["evidence report", `/program/${seed.pilotId}/report`], ["integrity", `/program/${seed.pilotId}/integrity`], ["security", "/security"], ["simulator", "/simulator"], ["50-wallet cohort", `/program/${seed.stressId}`], ["228-invoice spam programme", `/program/${seed.spamId}`]];
// The slow profile (a phone, CPU 4x, about 1.6 Mbit/s down with 150 ms of latency: the usual "slow 4G" figures) runs these only.
const SLOW_PAGES = new Set(["landing", "programme", "create", "evidence report", "50-wallet cohort"]);
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function measure(browser, path, profile) {
  const ctx = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  if (profile.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  if (profile.net) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: profile.net.latency, downloadThroughput: profile.net.down, uploadThroughput: profile.net.up });
  await page.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, long: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.long += Math.max(0, e.duration - 50); }).observe({ type: "longtask", buffered: true });
  });
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const res = performance.getEntriesByType("resource");
    const js = res.filter((e) => e.name.endsWith(".js") || e.initiatorType === "script");
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
    return { lcp: window.__m.lcp, cls: window.__m.cls, tbt: window.__m.long, fcp, jsKB: js.reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), 0) / 1024, requests: res.length, dom: document.getElementsByTagName("*").length };
  });
  await ctx.close();
  return r;
}

(async () => {
  const browser = await chromium.launch();
  const profiles = [{ name: "desktop", viewport: { width: 1280, height: 900 }, cpu: 1 }, { name: "phone (CPU 4x)", viewport: { width: 375, height: 812 }, cpu: 4 }, { name: "phone, slow network (CPU 4x, 1.6 Mbit/s, 150 ms)", viewport: { width: 375, height: 812 }, cpu: 4, slow: true, net: { latency: 150, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8 } }];
  const out = [];
  for (const prof of profiles) {
    for (const [name, p] of PAGES) {
      if (prof.slow && !SLOW_PAGES.has(name)) continue;
      const runs = [];
      for (let i = 0; i < (prof.slow ? 2 : 3); i++) runs.push(await measure(browser, p, prof));
      const m = (k) => med(runs.map((r) => r[k]));
      const row = { profile: prof.name, page: name, lcpMs: Math.round(m("lcp")), fcpMs: Math.round(m("fcp")), cls: +m("cls").toFixed(3), tbtMs: Math.round(m("tbt")), jsKB: Math.round(m("jsKB")), requests: m("requests"), dom: m("dom") };
      out.push(row);
      console.log(JSON.stringify(row));
    }
  }
  fs.writeFileSync(process.env.PERF_OUT || "/tmp/perf.json", JSON.stringify(out, null, 2));
  await browser.close();
})();
