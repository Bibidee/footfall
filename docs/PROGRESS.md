# Implementation progress

Phase 1 (initialisation and core implementation). Source of truth: the approved Build Specification.

## Checklist
- [x] Project structure, Hardhat + TypeScript + viem, lint, env template, .gitignore
- [x] E1 Contract: programmes, roster, invoices, activation, tiers, claim, refund, views, events
- [x] E2 Adversarial test suite (spec 9.3) and invariants, including hostile/re-entrant and fee tokens
- [x] E7 TypeScript helper: simulate-before-send, readable reverts, bounded log paging
- [x] Deploy script with token/decimals guards; local deployment verified
- [x] Read-only mainnet checks: chain id, QUSDC, `eth_getLogs` ranges (T1 read part, T2 read part)
- [x] Helper exercised end to end against a real JSON-RPC node (local hardhat node)
- [x] T2 / G1 on mainnet: real QUSDC `transfer` and `approve` + `transferFrom` with exact balance deltas (deployments/pilot-qie-1990.json `g1`)
- [x] T1 write path on mainnet: contract deployment and 25+ writes succeeded; `eth_getLogs` works at 10,000 blocks
- [x] T3 source verification: Footfall verified on the QIE explorer (standard-json-input via the Blockscout API)
- [ ] T5 QIE Wallet signing (browser; Phase 2 UI)
- [x] E3 Mainnet deployment (chain 1990): `0x5f76accd3f22a8d94e5b34f00858646717c6a471`, block 12204931
- [x] Funded rehearsal programme #1 on mainnet (own wallets, 2-minute interval, tagged rehearsal, NOT traction): non-roster invoice blocked, early repeat did not activate, 2 merchants activated, tier 1 claimed (0.2 QUSDC to builder), early refund blocked, tier 2 refunded (0.3 QUSDC to funder), escrow 0. Gate G4 mechanics demonstrated; G2 (independent pilot) is NOT met
- [x] Phase 2 UI (Next.js + Tailwind in `web/`): E4 create programme, E5 merchant view + checkout (`/pay/[programId]/[invoiceId]`, QR/link), E6 dashboard + evidence view, integrate page
- [x] Browser end-to-end test against a local chain (`scripts/e2e-ui.sh`, 21 checks)
- [x] QIE ID labels (`qie_reverse_lookup`): built in Phase 3, readability only. Not built: Safe path, CSV export
- [x] E8 (part): rehearsal programmes #1 to #3 on mainnet; web app deployed on Vercel (`docs/DEPLOYMENT.md`)
- [ ] E8 (rest): independent funder pilot (gate G2), three-minute video, submission (30 Nov 2026, 23:59 CET; the specification asks for 18:00)

## Decisions and deviations
See the Phase 1 completion report and `docs/KNOWN_LIMITS.md`.

## Mainnet findings (27 Nov 2026)
* QIE's public RPC under-estimates gas. A QUSDC `transfer` and `Footfall.createProgram` both ran out of gas with the
  estimated limit and reverted (no funds lost; the failed `createProgram` tx is
  `0xd2a879d1f44ff5667468c950be793b223ddf73c0b7f8688f7f321e7974a3fbee`). The helper now sets an explicit gas limit
  (per-function floor and buffered estimate); unused gas is refunded.
* Hardhat's own provider and `hardhat verify` do not use the sandbox proxy, so deployment and verification are done by
  `scripts/mainnet.ts` (viem + Blockscout API). Same bytecode and compiler settings.
* Rehearsal numbers are not traction and must never be presented as such.

## Phase 2 (premium interface): implemented and verified
Approved direction: "The Tally" (`docs/design/DIRECTION.md`, `direction-board.png`). Evidence: `docs/design/TEST_REPORT.md`.

- [x] Design system: tokens, type, spacing, depth, motion, components (`docs/design/DESIGN_SYSTEM.md`, `DESIGN.md`, `PRODUCT.md`, `.interface-design/system.md`)
- [x] Tailwind 4, self-hosted fonts, shadcn primitives re-skinned to the system
- [x] Pages: landing with the live ledger, create programme, programme dashboard (ledger, tiers, escrow, fixed policy, activity, deep-linkable evidence), merchant console (invoice, link, QR), checkout (two-step, mobile-first, receipt), integrate, not-found and error
- [x] Motion: ledger entrance, counter, transaction state on the control, disclosure, native route transitions, reduced-motion path (`docs/design/MOTION_REVIEW.md`)
- [x] Browser suite: 65 checks (flows, keyboard, focus, reduced motion, overflow at 375/768/1280, touch targets, axe, console, network hosts)
- [x] Read-only verification against QIE mainnet: 16 checks, UI matches an independent chain read
- [x] Critique, audit and guideline reviews with fixes (`docs/design/CRITIQUE_AND_AUDIT.md`); resource utilisation (`docs/design/RESOURCES.md`)
- [x] Gas: helper sets explicit limits (QIE RPC under-estimates)

### Outstanding after Phase 2
- [ ] QIE Wallet signing in its own browser (spec T5); the tests use an injected EIP-1193 shim
- [ ] Real-device testing (sticky hover, tap delay, safe areas, keyboard) and a screen-reader pass
- [x] Performance: viem split into a read path and an on-connect wallet path (done in Phase 3); [ ] measure on a mid-range phone
- [ ] Optional/cut-line: Safe path, CSV export
- [ ] Pilot with an independent funder (gate G2), recording, submission, and any deployment of the web app (not started)

## Phase 3 (full integration, testing and auditing): implemented and verified
Evidence index: `docs/AUDIT.md`, `docs/SECURITY.md`, `docs/PERFORMANCE.md`, `docs/MAINNET_E2E.md`, `docs/audit/`.

- [x] Contract self-review: Slither, 46 unit tests, 30-seed differential fuzz against a spec-derived reference model, mutation testing (29 of 29 behaviour-changing mutants killed by each suite), 100% coverage, gas profile. **Not independent.**
- [x] Defects found by that work and fixed: the first fuzz generator was vacuous (one activation across 30 seeds) and was rebuilt around coverage floors; mutation testing exposed two real gaps in the tests (payer exclusion in the fuzz suite, paid count in the unit suite)
- [x] Scaling: the dashboard no longer reads every invoice or scans every log. State first, history from the explorer index with a bounded RPC fallback, incremental refresh, bounded drawing (321 -> 46 RPC calls under invoice spam; 228 -> 4 invoice reads)
- [x] Defect exposed by the faster refresh and fixed: the "Recorded on-chain" receipt vanished when a claim or refund updated the tier; it now stays
- [x] Bundle: first-load JavaScript -36% on the landing page and -21% on the dashboard (Radix barrel removed, read-only viem client, wallet half on demand)
- [x] Security: header set and Content-Security-Policy (connect-src limited to the RPC, the explorer index and QIE's lookup), tested in a real browser; `npm audit --omit=dev` clean (PostCSS override); secret scan of the tree and all history; licence scan; font licences added
- [x] QIE ID names (QIE's read-only MCP server), lazy and optional; 30 tests plus a live-service check
- [x] Mainnet through the production UI: programme #2 (40 of 40 checks) and programme #3 on the final build (41 of 41 checks), with exact balance checks
- [x] Browser suite: 86 checks on the production build (84 in dev mode); 124 contract and data-layer tests
- [ ] Still open: independent audit; QIE Wallet signing in its own app (T5); real devices and screen readers; independent funder pilot (G2); recording and submission

## Deployment (Vercel): done and verified
Details and evidence: `docs/DEPLOYMENT.md`. Live at https://footfall-dusky.vercel.app.

- [x] `web/` made an npm workspace so a host can build it from its own directory (Root Directory `web`, with the shared helper in `../helper` included); a fresh clone builds with the same output
- [x] Vercel project created in the owner's personal scope with the seven public mainnet settings, Node 22, `npm ci --ignore-scripts`, Deployment Protection off; production deployed from commit `bdbfff8` (69 s to ready)
- [x] The deployed files are the ones the public source builds to: 24 of 24 content-hashed build files equal a clean build of the commit at Vercel's build path
- [x] `scripts/verify-live.js` (new): 26 of 26 checks on the live origin (full header set on 8 routes, CSP enforced by a real browser, caching, no cookies or storage, bad input, phone layout, hosts contacted, console)
- [x] `scripts/verify-mainnet-ui.js` pointed at the live site (it now accepts any host): 16 of 16, the pages equal an independent read of programme #1
- [ ] Not done: a wallet transaction through the deployed origin; QIE Wallet in-app signing; other regions and real phones; a custom domain

