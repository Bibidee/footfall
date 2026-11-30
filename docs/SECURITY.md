# Security

Scope: the whole repository. The contract's own review is in `docs/AUDIT.md`; this document covers the system around it: what can go wrong, which controls exist, what was tested and what is left. As in the audit, nothing here is independent assurance. Where a claim rests on a test, the test is named.

## 1. What is being protected

| Asset | Where it lives | Who can move it |
|---|---|---|
| Sponsor deposits (escrow) | the Footfall contract, in the settlement token (QUSDC) | nobody by hand. `claim` pays only the builder fixed at creation, `refund` pays only the funder fixed at creation, both only under the contract's rules |
| A visitor's wallet keys | the visitor's wallet | the visitor. The web app never sees a key and never asks for a signature over free text, only for transactions the visitor triggers |
| A visitor's funds during checkout | the visitor's wallet | the visitor, one approval for exactly the invoice amount, then one payment |
| Trust in what the dashboard shows | the browser | see section 4 |

There is no backend, database, account system, cookie, analytics script or secret in this project. Nothing is collected about a visitor.

## 2. Trust assumptions (what a failure of each would mean)

| Component | Assumed | If it misbehaves |
|---|---|---|
| QIE chain | produces blocks and honest timestamps within seconds | interval and window boundaries shift by that error; nothing else |
| Footfall contract | as reviewed | funds at risk. Not upgradeable: a defect needs a new deployment |
| QUSDC token | behaves like a plain ERC-20 | its administrator (an externally owned account) can give any address the power to burn tokens held by any other address, escrow included; today's only holder of that power burns just its caller's own tokens (`docs/KNOWN_LIMITS.md`, re-verified 28 Nov 2026); Footfall cannot prevent a change |
| QIE RPC endpoints | answer reads and relay transactions | one can show false state, or be on another chain, or be behind. A node must report the right chain before it is believed and a fallback far behind the others is not allowed to answer (4.6); the escrow's solvency is read from several nodes at one block and shown as **no verdict** if they contradict each other. The nodes are all QIE's own, so their agreement is not independent verification of the chain. A transaction is simulated against the node before it is sent and the wallet shows what it signs; check the transaction on the explorer |
| Explorer log index | answers log queries | it can only mislead the activity list, transaction links and extra-payment marks. Balances, tiers, activations and each wallet's first and activating payments come from contract state, not from it. The page compares list counts with state and labels a lagging or truncated list as such |
| The hosting provider (Vercel, `the-footfall.vercel.app`) and the DNS name | serve the build that was shipped | a hostile host could serve a hostile build; mitigations: public source, a build that reproduces (the live bundle equals a clean build of the commit: 24 of 24 content-hashed files, `docs/DEPLOYMENT.md` 4.1), the wallet's own transaction preview, a CSP that blocks any third-party destination. The host also sees each visitor's IP address, user agent and requested path in its own logs |
| QIE ID lookup service (`mcp.qie.digital`, QIE's read-only MCP server) | answers reverse lookups truthfully | at worst a wrong label next to an address. Only plain ASCII names are displayed, the address is always shown beside the name, and the name is never used for any decision. The service does learn which public addresses a visitor looked at, and the visitor's IP (see 4.5) |
| The injected wallet (QIE Wallet or any EIP-1193 provider) | signs what it shows | out of scope. In-app testing inside QIE Wallet has not been done (see section 8) |

## 3. Contract-level controls (summary)

Fixed terms and roster; payer exclusion; exact balance-delta checks on deposit and payment; `ReentrancyGuard` on every state-changing function; effects before interactions; custom errors; no admin, upgrade or pause. See `docs/AUDIT.md` for the evidence (46 unit tests, 30-seed differential fuzz, 29 of 29 mutants killed by each suite, 100% coverage, Slither).

## 4. Web application controls

### 4.1 Network surface: five origins on mainnet

The page talks to its own origin, the chain's JSON-RPC endpoint and the two QIE nodes it may fall back to (section 4.6), and on mainnet the explorer's log index and QIE's read-only name lookup. A Content-Security-Policy built from the build's own configuration enforces that:

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
font-src 'self'; connect-src 'self' <RPC origin> <fallback RPC origins> <explorer origin> <QIE ID origin>; object-src 'none'; base-uri 'self';
form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
```

Other response headers on every route: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` denying camera, microphone, geolocation, payment, USB and serial, `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security` (2 years, subdomains). `X-Powered-By` is removed. Fonts are self-hosted; there is no CDN, analytics or font host.

**The one deliberate weakness: `script-src 'unsafe-inline'`.** Next.js writes small inline bootstrap scripts into each page. Allowing them without a nonce is what keeps the pages static files; a per-request nonce would force every page to be rendered on demand and add a server round trip to every view. The compensations: scripts can only come from this origin, `eval` is refused in production, no user-supplied HTML is ever rendered (see 4.2), and `connect-src` means an injected script cannot send anything anywhere except the named origins. If the project later needs a stricter policy, nonces or hashes are the next step and cost the static delivery.

Tested in the browser against the production build (`scripts/e2e-ui.js`, section A4): the header set is present; a fetch to another origin is refused **by the policy** (the browser reports a `connect-src` violation, which proves it is not just the test network blocking it); `eval` and a script from a foreign origin are refused under the shipped policy; the app cannot be shown inside another page's frame; no console error or CSP violation occurs across every functional flow.

### 4.2 Input and output handling

* No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `localStorage`, `sessionStorage` or cookies anywhere in `web/` (checked by search). React escapes everything rendered, including every value read from the chain.
* Addresses are validated before use (checksum-insensitive, length and hex), rosters are parsed line by line with the offending line numbers named, amounts are parsed with at most 6 decimals and range-checked, programme and invoice ids must be whole numbers that fit the contract's types (uint256 and uint64): anything larger cannot exist and is reported as unknown (`web/lib/ids.ts`, `test/Ids.test.ts`), and nothing parses an id before it is validated.
* An invoice reference is hashed in the browser and only the hash goes on-chain. The interface tells merchants never to enter personal data.
* All outbound links to the explorer carry `rel="noreferrer"`.
* Deep links (`#wallet-0x...`) are matched against an address pattern before use.
* QIE ID names from the lookup service pass a strict filter before they are shown: ASCII letters, digits and hyphens only, ending in `.qie`, at most 96 characters. A lookalike-character name (for example a Cyrillic "a" in "admin.qie"), an emoji, markup, a name without the `.qie` ending or anything oversized is dropped and the plain address is shown (`test/QieId.test.ts`).

### 4.3 Transactions

Every write is simulated against the chain first, so a call that would revert is refused before the wallet is opened and the contract's custom error is translated into a sentence with the next step. Gas limits carry explicit per-function floors because QIE's RPC under-estimates (observed on mainnet). Approvals are for exactly the amount about to be spent. A rejected wallet prompt sends nothing and nothing retries by itself.

### 4.4 Cost and denial-of-service bounds on reads

Anything an outsider can make unboundedly large is never read in bulk. Enrolled merchants can create invoices without limit (the contract cost is theirs). Phase 2 read every invoice to draw the ledger, so one merchant could make the dashboard load thousands of calls. Now a programme costs six fixed reads, one read per roster wallet (at most 50) and at most two invoice reads per wallet (its first and activating payment, cached once paid), and the numbers in `LIMITS` (`web/lib/history.ts`) cap everything else. Measured: 321 RPC calls for a programme with 228 invoices before, 46 now; `getInvoice` reads dropped from 228 to 4. Full detail and the tests that guard it: `docs/PERFORMANCE.md`.

### 4.5 Privacy

Nothing is stored in the browser (no cookies, no local or session storage) and no analytics or third-party script exists; this was re-checked on the live site (`scripts/verify-live.js`). Besides the host that serves the page (Vercel), the only outside parties a visitor's browser contacts are the origins in 4.1 (the RPC nodes, the explorer's index and QIE's name lookup), and each sees what any web request reveals (IP address, user agent). Two points deserve a decision from whoever deploys this: the explorer index receives the programme id being viewed, and the QIE ID service receives one public wallet address when a visitor opens that wallet's row or connects a wallet. Both are optional at build time (`NEXT_PUBLIC_EXPLORER_API_URL`, `NEXT_PUBLIC_QIE_ID_URL=""`), and without the first the page uses the RPC alone, with the bounded history described in `docs/PERFORMANCE.md`.

### 4.6 Reading through more than one node (Phase 07)

Every read goes through `web/lib/rpc.ts`: a **guard** per node (the chain id is asked once before a node answers anything, a node on another chain is refused for the life of the page, a fallback more than 25 blocks behind the newest head any node has reported is not allowed to answer), a **failover** across the nodes (the node that answered last first; bounded attempts, an 8 s timeout per request; a node that did answer, for example with a revert, is believed because every node would say the same; if none answers the result is an error that says it is a connection problem, **never an empty result**) and, for the escrow's solvency, a **cross-check** (up to three nodes asked for the same block, compared on the block's hash and the figures, with four distinct outcomes: agreed, one source, **disagree** and unavailable; figures are never averaged or chosen between). The configured node is first and QIE Mainnet defaults to `rpc5mainnet.qie.digital` and `rpc2mainnet.qie.digital` as fallbacks; every node is named in the policy above, none by wildcard. Tests: `test/Rpc.test.ts` (20, scripted nodes) and blocks P1 to P5 of the browser suite (two real nodes, one made to fail, to lie about its chain and to contradict the other). Limits: `docs/KNOWN_LIMITS.md`; the phase record: `docs/archive/HACKATHON_PHASE_07.md`.

## 5. Supply chain

| Check | Result |
|---|---|
| `npm audit --omit=dev` (what ships) | **0 vulnerabilities**. One advisory chain (PostCSS, via Next's nested copy) was removed with an `overrides` entry that points Next at the patched PostCSS; the build and every browser test were re-run afterwards |
| `npm audit` (everything, including Hardhat and test tooling) | 46 advisories (8 high) remain, all inside the contract toolchain (mocha's serialize-javascript, solc's `tmp`, an old `ws` inside ethers v5, lodash, elliptic, bn.js and similar). None is in the shipped app, none runs on untrusted input (they run on the developer's machine against this repository), and the fixes need a Hardhat major upgrade. Accepted and listed here rather than hidden |
| Lockfile | `package-lock.json` committed; installs use `npm ci` |
| Licences (94 production packages) | MIT 68, ISC 10, Apache-2.0 6, OFL-1.1 3 (the fonts), 0BSD 2, BSD-3-Clause 1, plus two to note: `caniuse-lite` (CC-BY-4.0, build-time browser data, not shipped) and `@img/sharp-libvips` (LGPL-3.0-or-later native image library that Next can use server-side; this project uses no `next/image`, and the library is not part of any client bundle). No GPL or AGPL |
| Fonts | three SIL OFL 1.1 families, self-hosted, licence texts and sources in `web/app/fonts/` |
| Install scripts | none are run by the project's own scripts; `npm ci --ignore-scripts` works for the web build |
| Secrets in the repository | scanned across the working tree and all 7 commits: the real deployer and helper keys (read from the two gitignored files, never printed) appear nowhere; no private-key assignments, PEM blocks or token shapes in any revision. `.env`, `.env.*` (except `.env.example`) and `.keys.local.json` are gitignored |

## 6. Keys and operations

* The deployer key is a **throwaway** generated for this project and funded with a few QIE and under one QUSDC. It lives only in the gitignored `.env`. Treat it as disposable: after the hackathon, move any remaining funds and discard it.
* The browser test that drives mainnet signs in the test process (`scripts/mainnet-ui-e2e.js`); a key never enters a page.
* A production deployment needs: the `NEXT_PUBLIC_*` values from `web/.env.example` set at build time (they select the RPC, explorer and contract and also build the CSP), HTTPS (the policy adds `upgrade-insecure-requests`), and a custom domain only after checking that the host applies the headers from `next.config.mjs`. The app is deployed publicly on Vercel at https://the-footfall.vercel.app with exactly these settings (`docs/DEPLOYMENT.md`), and `scripts/verify-live.js` checks the headers on eight routes, the policy in a real browser, asset caching, the absence of cookies and storage, and bad input against the live origin (26 of 26). No custom domain has been added.
* Incident handling for a defect in the contract: stop recommending the deployment, tell funders, and deploy a fixed contract; there is no switch to pull.
* Reporting a vulnerability: open a private security advisory on the repository, or contact the maintainer named in the README. Please do not file a public issue for anything that puts funds at risk.

## 7. Verification evidence

| Claim | Evidence |
|---|---|
| Headers and CSP enforced in a real browser | `scripts/e2e-ui.js` section A4 (7 checks), run against the production build |
| No third-party hosts contacted | e2e check "network: only the app and the QIE RPC were contacted"; mainnet run adds the explorer |
| No client-side errors, including CSP violations | e2e and mainnet check "console: no errors or page exceptions across all flows" |
| Reads bounded however many invoices exist | `test/History.test.ts` (18 tests) and e2e section A3 (7 checks) |
| QIE ID names are safe, lazy and optional | `test/QieId.test.ts` (30 tests, plus a check against the live service with `LIVE=1`) and e2e section A2b |
| Secrets not committed | scan described in section 5 |
| Production dependency set clean | `npm audit --omit=dev` |
| The deployed bundle is what the public source builds to | 24 of 24 content-hashed build files of the live page equal those of a clean build of the commit at Vercel's build path (`docs/DEPLOYMENT.md` 4.1) |
| Headers, policy, caching and privacy claims hold on the deployed origin | `scripts/verify-live.js`, 26 checks against https://the-footfall.vercel.app (`docs/DEPLOYMENT.md` 4.2) |

## 8. Known gaps

1. **No independent audit** of the contract or the app.
2. **QIE Wallet in-app signing is untested.** The browser tests use a standard EIP-1193 provider; QIE Wallet exposes `window.qie` and the app prefers it, but a session inside the wallet's own browser has not been run.
3. **`script-src 'unsafe-inline'`** (section 4.1).
4. **Screen-reader and real-device testing** have not been done; automated axe scans, keyboard and reduced-motion checks pass.
5. **The explorer index is a dependency for complete history.** If it is down, the page falls back to a bounded RPC window and says so; if both fail, state is still correct and the activity list says it is unavailable.
6. **Dev-tooling advisories** listed in section 5.
7. **Third-party skills and scripts used while building** were read before use and kept out of the repository; the repository contains no vendored third-party code except fonts (licence files included).
