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
Approved direction: "The Tally" (`docs/archive/design/DIRECTION.md`, `direction-board.png`). Evidence: `docs/archive/design/TEST_REPORT.md`.

- [x] Design system: tokens, type, spacing, depth, motion, components (`docs/archive/design/DESIGN_SYSTEM.md`, `DESIGN.md`, `PRODUCT.md`, `.interface-design/system.md`)
- [x] Tailwind 4, self-hosted fonts, shadcn primitives re-skinned to the system
- [x] Pages: landing with the live ledger, create programme, programme dashboard (ledger, tiers, escrow, fixed policy, activity, deep-linkable evidence), merchant console (invoice, link, QR), checkout (two-step, mobile-first, receipt), integrate, not-found and error
- [x] Motion: ledger entrance, counter, transaction state on the control, disclosure, native route transitions, reduced-motion path (`docs/archive/design/MOTION_REVIEW.md`)
- [x] Browser suite: 65 checks (flows, keyboard, focus, reduced motion, overflow at 375/768/1280, touch targets, axe, console, network hosts)
- [x] Read-only verification against QIE mainnet: 16 checks, UI matches an independent chain read
- [x] Critique, audit and guideline reviews with fixes (`docs/archive/design/CRITIQUE_AND_AUDIT.md`); resource utilisation (`docs/archive/design/RESOURCES.md`)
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
Details and evidence: `docs/DEPLOYMENT.md`. Live at https://the-footfall.vercel.app.

- [x] `web/` made an npm workspace so a host can build it from its own directory (Root Directory `web`, with the shared helper in `../helper` included); a fresh clone builds with the same output
- [x] Vercel project created in the owner's personal scope with the seven public mainnet settings, Node 22, `npm ci --ignore-scripts`, Deployment Protection off; production first deployed from commit `bdbfff8`, then redeployed after the review of the shipped build (current: `00a0e1a`, ready in 54 s)
- [x] The deployed files are the ones the public source builds to: 24 of 24 content-hashed build files equal a clean build of the commit at Vercel's build path
- [x] `scripts/verify-live.js` (new): 26 of 26 checks on the live origin (full header set on 8 routes, CSP enforced by a real browser, caching, no cookies or storage, bad input, phone layout, hosts contacted, console)
- [x] `scripts/verify-mainnet-ui.js` pointed at the live site (it now accepts any host): 16 of 16, the pages equal an independent read of programme #1
- [ ] Not done: a wallet transaction through the deployed origin; QIE Wallet in-app signing; other regions and real phones; a custom domain


## Review of the shipped build (27 Nov 2026): defects found and fixed
The contract was re-read against the specification and no logic defect was found (one documented deviation, below). The web app, helper and deployment were re-read and probed in a real browser. Most defects were reproduced on the deployed site before any fix (the funding-form crash, the checkout crash, the id messages, the missing wallet listeners, the silent Connect button); the receipt time, the stale approval and the settings handling were found by reading and are covered by the new checks or by running the configuration with bad values. Every fix has a regression check: `scripts/e2e-ui.js` section A5 and the paid-time check in B4, and `test/Ids.test.ts`.

- [x] **Funding form crash.** Typing a decimal such as "2.5" into a tier threshold threw while rendering (`BigInt(2.5)`) and replaced the page with the error screen. Thresholds must now be whole numbers and the repeat interval a whole number of seconds; both are refused in words
- [x] **Checkout crash.** A connected wallet opening a mistyped or cut-off payment link (`/pay/abc/1`) threw in an effect. Ids are now validated once and only the parsed values are used
- [x] **Wrong error for impossible ids.** An id beyond uint256 (programme) or uint64 (invoice) said "the QIE RPC did not answer" and offered a retry; it now says the programme or link does not exist. A 78-digit id also no longer stretches the page on a phone
- [x] **Wallet changes not noticed.** A wallet that was already authorised reconnected silently without listening for account or network changes, so a later switch in the wallet left the old account on screen with no wrong-network warning. The page now listens for as long as it is open, clears a disconnected account, ignores out-of-order account changes, and no longer opens an "add network" prompt after the person declined a switch
- [x] **Silent Connect.** With no wallet installed, pressing Connect did nothing visible on most pages. Wallet problems now appear in one dismissible message under the header, and say that every programme can still be read
- [x] **Receipt time.** Right after paying, "Paid at" came from the device's clock. It is now the chain's time
- [x] **Stale approval.** The funding form stayed "approved" after a reward was raised. An approval now counts only up to the amount approved
- [x] **Public settings.** A blank setting could become chain 0 or an empty RPC address, and a malformed one could crash the page at load. A blank value now counts as not set, a malformed value fails the build, and a Vercel production build fails if a required setting is missing (`docs/DEPLOYMENT.md`)
- [x] **Documented deviation.** The window may start in the past (the specification says `start >= now`); harmless and deliberate (`docs/KNOWN_LIMITS.md`, `docs/AUDIT.md` O8)
- [x] **New evidence.** `scripts/verify-bytecode.js`: the code on mainnet is this repository's compiled source, identical outside the nine immutable slots, with the same metadata hash
- Ruled out after testing: stale answers mixing two programmes when moving between them (the page remounts); the RPC failing four different ways, or the explorer or name service failing (clear messages, nothing hangs, the programme still renders); broken documentation links (none in 20 files); advisories in what ships (none); the integration guide's code sample (it compiles against the helper in strict mode); the explorer's verification of the contract (still verified)
- [x] **Hydration fallback fixed.** React fell back to client rendering on about 1 in 100 page loads when script files arrived unevenly (hydration error #418, every route, both addresses). Found while verifying the new address; the cause (React's hydration cursor is one level too deep when it retries after pausing for a late script and no Suspense boundary is nearby) was found by instrumenting React. Fixed with Suspense boundaries around the providers and around the page content and footer: 0 failures in 1,650 loads of the stress test, where 3 of 400 failed before, and 0 in 650 loads of the deployed site. First tried with the boundary around the page content only: the footer was painted first and then pushed down (layout shift 0.12 to 0.16), so the footer is inside the boundary. Trade-off: page content is sent in a hidden block and revealed by a script, so it needs JavaScript. Details: `docs/KNOWN_LIMITS.md`, tool: `scripts/hydration-stress.js`
- Suite after the Sequencer below: 160 contract and data-layer tests (+1 skipped live check) and 136 browser checks on the production build (134 in dev mode); after the landing redesign it was 137 and 126 (124); before that, 129 and 105 (103)
- [x] Second site address `the-footfall.vercel.app` attached on 28 Nov 2026 (the plain `footfall.vercel.app` belongs to another Vercel account). Both addresses serve the same production deployment; the 16 content checks pass on it
- [x] Production redeployed on 28 Nov 2026 from `9fc9652` (the hydration fix): 26 of 26 live checks with the strict hydration rule (0 fallbacks in 28 page loads), 0 of 650 stress loads falling back on the live site, 16 of 16 content checks (the first run had one transient failure of the explorer's index, see `docs/DEPLOYMENT.md` section 4.3), the 24 build files equal a clean build of the commit at Vercel's build path, the Vercel build log and runtime logs show no warnings or errors
- [x] **Landing and programme redesign (28 Nov 2026; built on the branch and previewed, then replaced the same day by the Sequencer below; it was never in production).** The first screen is a live stage: the featured programme's recorded transactions replay on one time axis and the deposit turns into paid and refunded money (`web/components/stage`, the pure model in `web/lib/replay.ts`, 8 tests). A scroll-driven explainer replays the same stage through commit, deposit, settle and release (a stepper on a phone or with reduced motion). New: a blue proof band, a colour-coded role board, a ticker of the programme's recorded events with their transactions (pausable), a Skip control on the replay, scroll reveals (CSS only), a money strip and a score strip on programme pages, and a share image with Open Graph and X metadata. The page is white; each colour has one job (yellow earned money, green an activated wallet, blue evidence on the chain, red faults). No video files: the motion is code driven by the chain's own records. Measured on the production build: landing first-load JavaScript 195 kB (was 212 kB, the old ledger no longer loads there), LCP 364 ms and layout shift 0.013 on desktop, 196 ms and 0 on the throttled phone profile. Checks: `docs/archive/design/TEST_REPORT.md`, "Landing redesign"; system: `DESIGN.md`
- [x] **The Sequencer: the whole interface redrawn as an instrument (28 Nov 2026; on the branch, previewed, not yet in production).** The first landing redesign above was judged generic, a blueprint and a punch card were rejected, and the user chose the sequencer from six sketches. Every page now draws a programme as a small instrument (`DESIGN.md`, `docs/archive/design/DIRECTION.md`): wallets are tracks, the window is steps, a payment lights a pad, the repeat interval is a dashed cable, an activating payment is a ringed jade LED, and the contract's verdict is a display. The landing hero replays programme #1 from the chain's records on it, and two knobs (the repeat interval and the minimum payment) ask what the same recorded payments would have done under another policy: at an interval of 2:25 the first wallet's second payment, which came 2:24 after its first, would have missed (`web/lib/whatif.ts` mirrors the contract's activation rule; `web/lib/sequencer.ts` places the lights and picks the knob stops; 23 unit tests; the answer is computed in the browser, labelled "What if · not on chain" and written nowhere, `docs/KNOWN_LIMITS.md`). The programme ledger draws its tracks with the same component, the tiers are displays that light when money is earned, the ticker is a display, the proof is a spec plate, forms are wells and buttons are pills; tokens, depth, shapes and motion in `web/app/globals.css`. Also changed: the page's old Stage component was removed; text and background colours no longer transition (a mid-transition colour failed axe for a moment); a very large amount in a tier display steps down in size instead of overflowing a phone. Measured: 160 tests, 136 browser checks on the production build (134 in dev mode), 0 of 150 landing loads fell back to client rendering, landing first-load JavaScript 200 kB, landing LCP 304-312 ms and layout shift 0.01 on desktop (`docs/archive/design/TEST_REPORT.md`, "The Sequencer"; `docs/PERFORMANCE.md`)

## The eight-phase directive (28 to 29 Nov 2026)

One bullet per phase; the phase record has the evidence, and `docs/archive/HACKATHON_FINAL_REPORT.md` has the consolidated numbers.

- [x] **Phase 01, baseline** (`docs/archive/HACKATHON_PHASE_01.md`): `main` fast-forwarded to the Sequencer branch with every commit and its authorship kept; production deployed by that push (`b436f11`); the deployed bytecode compared with the source (5 of 5).
- [x] **Phase 02, structure** (`docs/archive/HACKATHON_PHASE_02.md`): public and application shells, nine-section navigation, states, responsive design; the owner's Sequencer design kept in place of the directive's proposed palette.
- [x] **Phase 03, programmes and commerce** (`docs/archive/HACKATHON_PHASE_03.md`): bounded discovery that states its coverage, a validated six-stage wizard, a seven-tab dashboard, merchant workspace and invitation links, checkout in every state.
- [x] **Phase 04, integrity and exposure** (`docs/archive/HACKATHON_PHASE_04.md`): exposure model and simulator, integrity observations with coverage and no score, funding-relationship lookup.
- [x] **Phase 05, QIE integration** (`docs/archive/HACKATHON_PHASE_05.md`): wallet discovery and handling, QIE ID, off-chain merchant consent, a live configuration check, test-network labelling; QIEDEX and QIE Safe recorded as not integrated.
- [x] **Phase 06, evidence** (`docs/archive/HACKATHON_PHASE_06.md`): public evidence report with a recomputed policy hash, JSON, CSV and print exports, a file checker, the developer page, a read-only example; checked against mainnet programme #3 (14 of 14).
- [x] **Phase 07, security and reliability** (`docs/archive/HACKATHON_PHASE_07.md`): the contract re-read against the directive's twenty areas (no change needed), the token's roles re-verified from the chain, a guarded multi-node RPC layer and an escrow cross-check, plain messages for every error, lazy dashboard tabs, new tests for discovery, roles, navigation and every failure mode; **the production deployment is waiting for the owner's confirmation**.
- [x] **Phase 08, submission** (`docs/archive/HACKATHON_PHASE_08.md`): README, judge guide, differentiation, demonstration script, pitch, roadmap, submission text against the official rules, an assessment against the official weights, the final report. **Nothing was submitted**; the demo video, team presentation and team text are the owner's.
- [ ] Owner: authorise the production deployment; record the video; prepare the presentation; write the team text; choose the track; submit before 23:59 CET on 30 Nov 2026.
- [x] **Final remediation** (`docs/archive/HACKATHON_FINAL_REMEDIATION.md`, 29 Nov 2026): snapshot-consistent reads, a scoped evidence checker, transaction recovery, refresh race protection and funding coverage; documentation reconciled; deployed from `main` (`docs/RELEASE.md`)
