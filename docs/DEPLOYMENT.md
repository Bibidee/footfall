# Deployment

> **Current status and history.** The live site now serves the build recorded in [`RELEASE.md`](RELEASE.md) (the authoritative release record: revision, deployment id, rollback target, results). The tables below describe the 28 Nov 2026 deployment of `9fc9652` and are kept as a historical record. Since 29 Nov 2026 production is built from `main` by the Git integration: a push to `main` starts a production deployment.

The web app is live on Vercel under its default `vercel.app` domain, reading the Footfall contract on QIE mainnet.

**https://the-footfall.vercel.app** (also reachable at https://footfall-dusky.vercel.app, the name Vercel assigned when the project was created)

Only the web app is hosted there. The contract (`0x5f76accd3f22a8d94e5b34f00858646717c6a471`, chain 1990) lives on QIE and does not depend on the host: if the site disappears, programmes, claims and refunds still work through any other client of the contract.

| Landing | Programme #1 | A paid invoice on a phone |
| --- | --- | --- |
| ![Landing](archive/design/screens/live/live-landing-desktop.png) | ![Programme #1](archive/design/screens/live/live-programme-desktop.png) | ![Paid invoice](archive/design/screens/live/live-checkout-paid-mobile.png) |

These images are screenshots of the live site **as it was on 27 Nov 2026, in the interface before the Sequencer redesign**, taken by the verification scripts below. They are kept as a dated record of that deployment check; screenshots of the final build are in `docs/screens/`. Programme #1 is the labelled **rehearsal** (wallets the builder controls, a 2-minute repeat interval); it is not traction, and the page says so.

## 1. What is deployed

| Item | Value |
| --- | --- |
| Production URL | `https://the-footfall.vercel.app`, added on 28 Nov 2026. `https://footfall-dusky.vercel.app`, the name Vercel assigned at creation, serves the same deployment. The plain `footfall.vercel.app` belongs to another Vercel account (Vercel refuses it with `owned-on-other-team`). No custom domain |
| Source | `Bibidee/footfall`, commit `9fc9652d6e98881d6cb7aa743395e737765bb706` on the development branch (at the time not merged into `main`; it has been since) |
| Created | 28 Nov 2026 11:42:59 UTC; ready 11:44:05 UTC (66 s including a 58 s build) |
| History | first deployed on 27 Nov 2026 from `bdbfff8`; redeployed after the review of the shipped build (`docs/archive/PROGRESS.md`): `7e296cd`, then `00a0e1a`; then `9fc9652` (current), which adds the two Suspense boundaries that stop React falling back to client rendering (section 4.6). Every check below was re-run on the current deployment |
| Where it runs | Vercel, built in Washington D.C. (`iad1`, 2 cores, 8 GB); server-rendered routes run in `iad1` |
| Routes | `/`, `/create`, `/integrate` and `/icon.svg` are static; `/program/[id]`, `/program/[id]/merchant` and `/pay/[programId]/[invoiceId]` are server-rendered shells (the data is read in the browser from the QIE RPC) |
| Build output | identical to a local build: first-load JavaScript 212 kB (landing), 191 kB (create), 132 kB (integrate), 186 kB (checkout), 215 kB (programme), 215 kB (merchant console) |

Later commits on the branch change only documentation, scripts and screenshots. To confirm that for any later commit: `git diff 9fc9652 HEAD --stat -- web helper package.json package-lock.json` prints nothing while the deployed app is current.

## 2. Project settings

Recreate the project with these settings; every one of them matters.

| Setting | Value | Why |
| --- | --- | --- |
| Framework preset | Next.js | |
| Root Directory | `web` | the app is the `web` npm workspace |
| Include source files outside the Root Directory | **on** | `web/lib/*` imports the shared TypeScript helper from `../helper` |
| Node.js | 22.x | also pinned by `engines` in `web/package.json` |
| Install command | `npm ci --ignore-scripts` | installs exactly what `package-lock.json` pins and runs no dependency lifecycle scripts. From inside `web/` npm installs only that workspace: 135 packages in 12 s, 0 vulnerabilities reported |
| Build command | default (`npm run build`, which is `next build`) | |
| Output directory | default | |
| Deployment Protection | **off** | the site is meant to be public; every deployment URL, previews included, opens without a Vercel login |
| Git | linked to `Bibidee/footfall`; production branch left at the repository default (`main`; Settings, Git, Production Branch in the dashboard) | pushes to other branches create preview deployments |

Environment variables, all plain text and public (they are compiled into the browser bundle), set for production, preview and development. They are the values in `web/.env.example`:

```
NEXT_PUBLIC_CHAIN_ID=1990
NEXT_PUBLIC_RPC_URL=https://rpc1mainnet.qie.digital
NEXT_PUBLIC_EXPLORER_URL=https://mainnet.qie.digital
NEXT_PUBLIC_FOOTFALL_ADDRESS=0x5f76accd3f22a8d94e5b34f00858646717c6a471
NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK=12204931
NEXT_PUBLIC_TOKEN_SYMBOL=QUSDC
NEXT_PUBLIC_FEATURED_PROGRAM_ID=1
```

`NEXT_PUBLIC_QIE_ID_URL` and `NEXT_PUBLIC_EXPLORER_API_URL` are deliberately unset, so the defaults apply: QIE's name lookup service and the explorer's log index. These values are read **at build time** and also build the Content-Security-Policy (`web/next.config.mjs`); changing one needs a new deployment, not just a restart. There are no secrets in the project, and none are needed.

`NEXT_PUBLIC_RPC_FALLBACK_URLS` is also unset on purpose: on chain 1990 it defaults to QIE's own `rpc5mainnet.qie.digital` and `rpc2mainnet.qie.digital`, which the app reads from only if `NEXT_PUBLIC_RPC_URL` does not answer (each is checked for the right chain and for keeping up first), and which it also asks, with the first, for the escrow's solvency at one block. Every one is written into the Content-Security-Policy, so changing the list needs a new build; an empty value switches fallbacks off. To verify a deployment built before fallbacks existed, run `EXPECT_RPC_FALLBACKS="" node scripts/verify-live.js`.

**The build refuses bad settings.** `web/next.config.mjs` checks these values before building. A value of the wrong shape (a non-numeric chain id or deploy block, a malformed contract address, an RPC or explorer address that is not a URL) fails every build with a message naming it, and on a Vercel production build a missing required value fails too, so a mistake in the project's settings cannot put a site that cannot read the contract in front of visitors. Local and preview builds may leave the contract unset (the pages then say no contract is configured). A blank value counts as not set.

## 3. Deploying and updating

* The project's production branch is the repository default, `main` (merged and pushed on 29 Nov 2026; at the time of the 28 Nov deployment it had not been). With the Git integration, a push to `main` starts a production deployment and a push to any other branch a preview. Checked: pushing the documentation commit `995c29f` to the development branch started a preview deployment with no action from anyone (Git source, ready in 49 s, reachable only at the branch's own preview URL), and production stayed on `bdbfff8`. A push to `main` was not tried.
* The current production deployment was created from the feature branch at the commit above with Vercel's deployment API: a Git source (`org`, `repo`, `ref`, `sha`) and `target: production`.
* To publish a newer commit the same way, repeat that call with the new `ref` and `sha`; the production domain then moves to it. Merging to `main` and letting the integration build it is the ordinary route. Promoting a ready preview and rolling back to an earlier deployment are Vercel dashboard actions (Deployments); those two were not exercised here.
* Re-run the checks in section 5 after every production deployment.

## 4. What was verified on the live site (current deployment, 28 Nov 2026)

All checks are read-only (no key, nothing spent) and ran in a real Chromium browser against the public URL, anonymously.

### 4.1 The deployed code is the public source

The landing page names 24 content-hashed build files (JavaScript, CSS, fonts). A clean build of the same commit (`9fc9652`) made **at Vercel's own build path** (`/vercel/path0/web`, with the environment above) produced the same 24 file names, so the live bundle is what the public source builds to. (On the previous commit, `00a0e1a`, a build made in another directory matched 20 of 24; the other four are small entry chunks (`main-app`, `app/layout`, `app/page`, `app/error`) whose contents differ only in webpack's numeric module ids, which Next derives from the build directory.) To repeat:

```bash
curl -s https://the-footfall.vercel.app/ | grep -oE '/_next/static/[A-Za-z0-9_./%-]+\.(js|css|woff2)' | sort -u > /tmp/live-assets.txt
git init /vercel/path0 && cd /vercel/path0          # Vercel's build path; needs permission to create /vercel
git fetch --depth 1 https://github.com/Bibidee/footfall 9fc9652d6e98881d6cb7aa743395e737765bb706 && git checkout FETCH_HEAD
cd web && npm ci --ignore-scripts
set -a && . ./.env.example && set +a && npm run build
grep -oE '/_next/static/[A-Za-z0-9_./%-]+\.(js|css|woff2)' .next/server/app/index.html | sort -u | diff - /tmp/live-assets.txt && echo identical
```

### 4.2 Headers, policy, caching and privacy: `scripts/verify-live.js`, 26 of 26

| Area | Checked |
| --- | --- |
| Access | the landing page answers 200 to an anonymous browser over HTTPS from the expected host (no login wall) |
| Headers on 8 routes | `/`, `/create`, `/integrate`, `/program/1`, `/program/1/merchant`, `/pay/1/1`, `/icon.svg` (all 200) and an unknown route (404) each carry the full set: a Content-Security-Policy whose `connect-src` is exactly `'self'` plus the three QIE origins, with `default-src 'self'`, no `unsafe-eval`, no wildcard or foreign script host, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` and `upgrade-insecure-requests`; `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin-when-cross-origin`; a `Permissions-Policy` denying camera, microphone, geolocation, payment, USB and serial; `Cross-Origin-Opener-Policy: same-origin`; `Strict-Transport-Security` of at least a year with subdomains; no `X-Powered-By` |
| Policy enforced by the browser | a connection to another origin is refused with a `connect-src` violation; under the policy the host sends, `eval` is refused and a script from another origin is refused; the app cannot be shown inside another page's frame |
| Caching | build JavaScript and the self-hosted fonts are `public, max-age=31536000, immutable` and served from the same origin; pages revalidate (`max-age=0, must-revalidate`), so a new deployment is seen at once |
| Privacy | after loading a programme page there are no cookies, no local or session storage and no service worker |
| Bad input | `/program/abc` says the programme does not exist and why; an id the contract does not know (read from mainnet) says "No programme has this ID"; `/pay/x/y` says the link is not valid; an unknown address returns the app's own 404 page |
| Phone | at 390 px none of the six pages scrolls sideways |
| Network and console | the browser contacted only the app and the QIE origins (`rpc1mainnet.qie.digital`, `mainnet.qie.digital`; `mcp.qie.digital` appears when a wallet row is opened); no request failed; no console error or page exception on any visit, and React never fell back to client rendering (0 hydration errors in 28 page loads on this deployment) |

A first run reported one failure that was the script's own: the browser logs a console error for the 404 it is deliberately sent at `/no-such-page`. The script now attributes console errors to the URL that caused them and ignores only that one, so any other failing resource still fails the run.

A second run, on the new address and before the fix in section 4.6, reported one console error that was not the script's and not the address's: React's hydration error #418 on the landing page (see `docs/KNOWN_LIMITS.md`, "Page content needs JavaScript to appear"). It happened on about 1 page load in 100, on both addresses and on every route. For a while the script counted it apart and tolerated up to 1 load in 5; since the fix it fails on any occurrence, and the run above is the first on the fixed build.

### 4.3 The pages say what the chain says: `scripts/verify-mainnet-ui.js`, 16 of 16

Pointed at the live site with `BASE`. It first reads programme #1 straight from the QIE RPC (not through the app), then checks the live pages against it: 2 of 3 enrolled wallets activated, tier 1 claimed (0.2 QUSDC), tier 2 refunded (0.3 QUSDC), the policy hash, 11 of 11 events in the activity list, 7 of 7 settlement transactions linked to the explorer, both qualifying receipts for the first activated wallet, paid invoice #1 linking to its real payment transaction, only the allowed hosts contacted, no console errors.

On the current deployment the first run reported 15 of 16: its one failure was a console error for a request to the explorer's log index, which the browser reported as a CORS error with no response header. That service had answered that one request without the CORS header it sends on every other (how a gateway error from it looks to a page), every content check in the same run passed (the page found the payment transaction anyway), the same URL answered 200 with the header on three direct requests straight afterwards, and the second run passed 16 of 16. The check stays strict, so an explorer outage still shows up in it.

### 4.4 Vercel's own records

* Build log: install 15 s (135 packages, 0 vulnerabilities), compiled in 10 s, 7 static pages generated, route table and sizes equal to the local build, no warnings or errors; the build step took 58 s. The build also runs the settings check of section 2.
* Runtime logs for the deployment from 11:19 to 12:04 UTC, which covers every check and stress run on it: no entries, errors or otherwise.
* The page contains no Vercel analytics or insights script (no `/_vercel/` reference).

### 4.5 Timing as seen from one location (informational)

From the sandbox that ran the checks, one location:

* Whole-response time (headers and body) for each route was 91 to 301 ms in the run on the current deployment, counting a first and a second request per route. The first request to the three server-rendered routes took 301, 135 and 140 ms; no multi-second cold start was seen.
* On a 390 px phone profile (network and CPU not throttled): time to first byte 92 to 267 ms, DOM content loaded 142 to 293 ms, load 144 to 754 ms (the landing page is slowest because it also reads mainnet).

These show the host is fast to answer, not what a particular phone on a particular network will feel; `docs/PERFORMANCE.md` has the page-weight and throttled-CPU measurements.

### 4.6 React no longer falls back to client rendering

Before this deployment, on about 1 page load in 100 (1 to 2 of 100 loads of the deployed site on 28 Nov 2026), on both addresses and every route, React reported hydration error #418, threw away the HTML the host had sent and rendered the page again in the browser. Visitors saw at most a restarted opening animation, but it showed as a console error. Two Suspense boundaries remove it: one around the providers (`web/app/layout.tsx`) and one around the page content and footer (`web/components/shell/Shell.tsx`). The cause, the measurements and the cost are in `docs/KNOWN_LIMITS.md` ("Page content needs JavaScript to appear").

On the current deployment:

* **Both boundaries are in the HTML the host sends**, on both addresses: a boundary opens right before the page shell and another right after the header, and the page content arrives in a hidden block that a small inline script reveals. `scripts/e2e-ui.js` checks the same structure on every build.
* **The live check fails on any fallback and passes:** `scripts/verify-live.js` counted 0 hydration errors in 28 page loads (section 4.2).
* **Stress test on the deployed site:** `scripts/hydration-stress.js` with every script file delayed by a random 0 to 1,200 ms: 0 of 300 loads of the landing page on `the-footfall.vercel.app`, 0 of 150 on `footfall-dusky.vercel.app`, 0 of 100 of `/program/1` and 0 of 100 of `/create`, so 0 of 650. At the rate seen before the fix (1 to 2 per 100) 6 to 13 would have failed. The runs took about 3 s per load and ran from this one sandbox, two at a time, on 28 Nov 2026.

## 5. Re-running the checks

```bash
npm ci
npm run compile                         # verify-mainnet-ui.js reads the ABI from artifacts/
npx playwright install chromium         # if no Chromium is installed
BASE=https://the-footfall.vercel.app OUT=/tmp/live node scripts/verify-live.js
BASE=https://the-footfall.vercel.app OUT=/tmp/live node scripts/verify-mainnet-ui.js
BASE=https://the-footfall.vercel.app ROUTE=/ N=200 node scripts/hydration-stress.js   # how often React falls back to client rendering when scripts arrive unevenly (about 3 s per load)
node scripts/verify-bytecode.js         # the contract on mainnet is this repository's compiled source (no BASE)
```

Behind an HTTPS proxy, run the second command with `NODE_USE_ENV_PROXY=1` (Node's built-in `fetch`, which the script uses to read the chain directly, ignores `HTTPS_PROXY` otherwise). `verify-live.js` expects the mainnet configuration above; for another configuration, change `CHAIN_HOSTS` at the top of the script.

## 6. Not verified, and things to know

* **No transaction was signed through the deployed origin.** The write paths (fund, invoice, pay, claim, refund) were run on mainnet through the same production build served locally (`docs/MAINNET_E2E.md`), and section 4.1 shows the deployed files are the ones that build produces from the public commit. QIE Wallet's own in-app signing is still untested (`docs/SECURITY.md`, known gaps).
* **One vantage point.** Not checked: other regions or networks, real phones, networks that block `vercel.app`, or QIE's RPC and explorer from restricted networks. If the QIE RPC is unreachable the page says so; the chain is unaffected.
* **Previews are public.** Deployment Protection is off, so every push creates a preview anyone with the URL can open. They contain only the public app, pointed at mainnet with the same settings.
* **The host sees request metadata** (IP address, user agent, path) in its own logs, like any host. The app sets no cookies, stores nothing in the browser and loads no analytics (checked above). This is a trust assumption in `docs/SECURITY.md`.
* **`Access-Control-Allow-Origin: *`** is sent by Vercel on the prerendered landing page. It makes the public HTML readable by other sites; the pages hold no credentials, cookies or private data.
* **`script-src 'unsafe-inline'`** remains, as documented in `docs/SECURITY.md` section 4.1.
* **The page content needs JavaScript to appear.** The fix in section 4.6 makes React send the page content in a hidden block that an inline script reveals; with JavaScript off only the header shows. The app needs JavaScript for everything it does (`docs/KNOWN_LIMITS.md`).
* A custom domain was not added. The policy uses `'self'`, so it follows a new domain, but the checks above should be re-run on it.
