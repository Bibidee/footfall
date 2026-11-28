/**
 * Renders scripts/share/share-image.html (1200 x 630) to web/app/opengraph-image.png and web/app/twitter-image.png.
 *   node scripts/share/render-share-image.js [outDir]      (default: web/app; give a folder to preview without touching the app)
 * The figures in the image are programme #1's (2 of 3 wallets activated, 0.2 QUSDC paid, 0.3 refunded), a rehearsal read from the chain.
 */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto("file://" + path.resolve(__dirname, "share-image.html"));
  await page.evaluate(() => document.fonts.ready);
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, "../../web/app");
  const out = path.join(dir, "opengraph-image.png");
  await page.screenshot({ path: out });
  fs.copyFileSync(out, path.join(dir, "twitter-image.png"));
  await browser.close();
  console.log("wrote", out, fs.statSync(out).size, "bytes");
})().catch((e) => { console.error(e); process.exit(1); });
