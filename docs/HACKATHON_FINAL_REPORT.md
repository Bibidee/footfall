# Footfall: final report, Phases 01 to 08

Recorded on 29 Nov 2026. This is the consolidated record of the eight-phase implementation: what exists, what was tested and how, what is deployed, and what is **not** done. Where something was not executed, not verified, or is the owner's to do, it says so. The per-phase records are `docs/HACKATHON_PHASE_01.md` to `08`; this report does not replace them, and it does not repeat their tables.

**The short version.** The product is built, tested and committed. The contract is the one deployed on QIE Mainnet on 27 Nov 2026, unchanged and verified byte-for-byte against the source. The interface was rebuilt in Phases 02 to 07 (the Sequencer design the owner chose, kept). Every phase passed with documented limitations. **The live site still serves the first Sequencer build** until the owner authorises the production deployment. **Three mandatory submission items are the owner's and do not exist yet**: the demo video, the team presentation and the team and contribution text. There is no external user.

## A. Repository and release state

| Item | Value |
| --- | --- |
| Repository | https://github.com/Bibidee/footfall (public) |
| Default branch | `main` (verified: the remote's `HEAD` points at `refs/heads/main`) |
| Final commit | the head of local `main` (`git log -1 main`; the implementation is `f8b0919`, and the commits after it are documentation only). The exact hash is in the message that accompanies this report |
| Working tree | clean after the final commit |
| Remote synchronisation | **`origin/main` is at `b436f11` and local `main` is several commits ahead** (pushing `main` deploys production and waits for the owner). The development branch on GitHub is kept in step with local `main` by fast-forward pushes only |
| Canonical production URL | https://the-footfall.vercel.app (alias of `footfall-dusky.vercel.app`; no custom domain) |
| Deployed revision | **`b436f11`** (`dpl_H5DhAsrFDKWhFDTto5dAgLDmKgMd`, target production, `READY`): the first Sequencer build. It is the last verified production deployment and the rollback target. The reviewed build is at `https://footfall-ocd3m66x3-bibidees-projects.vercel.app` (a public preview of the implementation commit `f8b0919`) (preview deployment, public) |
| Mainnet contract | [`0x5f76accd3f22a8d94e5b34f00858646717c6a471`](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471?tab=contract), chain 1990, deployed at block 12,204,931 in [`0x5da90fcf…d20b7`](https://mainnet.qie.digital/tx/0x5da90fcf4c45b373fff7fb2d00b178e9a8e50dc4065a0a02cbdc5baa96fd20b7) (2,353,426 gas), source verified. Bytecode check `scripts/verify-bytecode.js`: 5 of 5 on 29 Nov 2026 |
| Settlement token | QUSDC `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`, 6 decimals |
| Licence | MIT (`LICENSE`, added in this run) |

**Remaining owner actions** (details in `docs/HACKATHON_PHASE_08.md` section 4): authorise the production deployment naming the commit; record the demo video; prepare the team presentation; choose one track; write the team and contribution information; submit before 23:59 CET on 30 Nov 2026; confirm the licence holder's name; decide whether to buy an independent contract review; authorise any further mainnet transaction (wallets, maximum QUSDC, maximum gas) if a rehearsal of the final interface is wanted.

## B. Phase completion

Classification: **Passed**, **Passed with documented limitations**, **Blocked**, **Incomplete**. Nothing is classed *Passed* where a limitation matters.

### Phase 01: repository, deployment and engineering baseline: **Passed**

* **Objectives.** Establish what exists, put the complete implementation on `main` (the default branch held only a README), record the deployment truth, the rollback points and the open risks.
* **Implemented.** `main` was fast-forwarded to the Sequencer branch (24 commits, authorship kept, nothing rewritten); pushing it deployed production by itself (`dpl_Cugh4PrdnmExeJ9M5uv4oeQhpD9i`, then `dpl_H5DhAsrFDKWhFDTto5dAgLDmKgMd` for `b436f11`); the deployed bytecode was compared with the source.
* **Files.** `docs/HACKATHON_PHASE_01.md`; two commits (`d316ba3`, `b436f11`: 3 files, plus two stale selectors fixed in a check script).
* **Decisions.** The owner's Sequencer design stays; `main` only moves at verified boundaries; no tool attribution, co-author or generated-by line anywhere.
* **Tests.** `npm run verify`: 160 passing, 1 pending; browser suite 136 of 136 on the production build; hydration stress 0 of 150 fell back; bytecode 5 of 5; `check:qie`; production `verify-live` 26 of 26 and `verify-mainnet-ui` 16 of 16 (after two stale selectors in the script were fixed; neither was a product defect).
* **Limitations.** One RPC configured (resolved in Phase 07); every mainnet programme concluded; no QIE Wallet available.

### Phase 02: product structure and responsive design: **Passed with documented limitations**

* **Objectives.** The directive's structure inside the chosen design: landing sections, an application shell with navigation, states, responsive layouts, accessibility rules.
* **Implemented.** A public shell and an application shell (nine sections, a sidebar from 1024 px and a scrollable strip below it); the landing page's sections (problem, the explainer on the instrument, proof band, role bands, bounds, final call); loading, empty and error states; no listed route that does not exist.
* **Files.** One commit with Phases 03 and 04 (`1428e8f`: 97 files, +8,411 −1,131).
* **Decisions.** The directive's forest and lime palette and its advice against condensed display type were **not applied**: the owner chose the Sequencer from six sketches and said it is not to change. Text and background colours never transition (axe measures contrast mid-transition); jade is always ringed so colour is never the only signal.
* **Tests.** Browser suite 249 of 249; responsive check 258 of 258 (25 routes and states and five wizard stages at 360, 390, 768, 1024, 1440 and 1920 px); 320 unit tests; every control at least 40 px at 375 px.
* **Limitations.** Real phones, screen readers and QIE Wallet were not covered.

### Phase 03: programme management, funder experience and merchant commerce: **Passed with documented limitations**

* **Objectives.** Discovery, a funder workspace, guided creation, a programme dashboard, merchant onboarding and workspace, customer checkout.
* **Implemented.** A public explorer (search by id or address, status filters) and "my programmes" with roles; a six-stage wizard validated against the contract's own rules; a seven-tab dashboard with fifteen analytics figures that each state what they count and where they come from; the merchant workspace and invitation links; checkout in every handled state (unknown invoice, paid, wrong wallet, wrong network, short balance, no wallet).
* **Decisions.** The contract indexes no participant, so discovery walks ids newest-first in pages of 20, at most 200 programmes, six reads at a time, and **always says how much of the contract it covered**; settled programmes are cached for good, live ones for 30 s.
* **Tests.** `Lifecycle` 11 (every participant, start to finish, on a real contract), `Wizard` 26 (including 400 generated programmes judged identically by the wizard and the contract), `Cohort` 25, `Analytics` 21, `Policy` 6, `QieId` 47; browser blocks W1 to W5 and P1; a programme with 228 invoices opens in 47 RPC calls against 28 for a quiet one.
* **Limitations.** No indexer: history depends on the explorer's index and the explorer is one source; the discovery module itself had no direct tests until Phase 07 (see there).

### Phase 04: adoption integrity engine and economic exposure analysis: **Passed with documented limitations**

* **Objectives.** Say plainly what the rule does not prove and give a funder the means to price it.
* **Implemented.** A corrected exposure model (cumulative and marginal reward against the cheapest forcing cost `2 × minimum × threshold`) with a simulator whose scenario is carried in the address; an integrity engine reporting payer concentration, repeat-payer behaviour, amount bands and timing with numerators, denominators and coverage, **and no score or verdict**; a funding-relationship lookup through the explorer's index.
* **Tests.** `Economics` 14, `Integrity` 27, `Funding` 13; the browser's integrity and simulator blocks.
* **Limitations.** The observations are heuristics with printed thresholds, not calibrated against data; identity evidence is only as good as the QIE ID registry; the funding lookup sees QUSDC only, one hop, through one index.

### Phase 05: QIE ecosystem integration: **Passed with documented limitations**

* **Objectives.** Use QIE's components for what they offer, and say what was not verified.
* **Implemented.** Wallet discovery (EIP-6963, `window.qie`, then `window.ethereum`) with explicit connect, switch account and network, rejection and stale-account handling; QIE ID names in both directions, beside the address; optional off-chain merchant consent signatures; a live check of the build against the chain with a banner on any mismatch and a "test network" banner on any chain that is not 1990; QIEDEX recorded as not integrated (an external route is linked); contract-wallet support.
* **Tests.** `NetCheck` 8, `Consent` 15, `SmartWallets` 4; browser blocks Q1 to Q5; 281 of 281 browser and 258 of 258 responsive checks at the time.
* **Limitations.** **Not tested inside QIE Wallet**; QIEDEX and QIE Safe not integrated.

### Phase 06: evidence, financial reporting and commercial readiness: **Passed with documented limitations**

* **Objectives.** A reviewer must see why a grant was released, and a funder must be able to take that to a board.
* **Implemented.** A public evidence report per programme (eleven sections, each tagged exact or derived); a policy hash recomputed in the browser (match, mismatch or not verified); JSON, activation CSV and payments CSV exports and a print route; a checker for a file somebody sent; a rewritten developer page; a runnable read-only example; the commercial strategy, pilot proposal and onboarding documents.
* **Files.** `39386c7` (9 files), `5b197d8` (2), `9357a9e` (21 files, +1,234 −33).
* **Tests.** `Report` 24, `Example` 8; browser blocks R1 to R7; a whole browser run of 351 of 351 and a responsive run of 318 of 318 at that commit; `scripts/verify-mainnet-evidence.js` **14 of 14 against mainnet programme #3**. Defects found and fixed: the report crashed in the browser (a date format `Intl` rejects), a 26 px overflow on the simulator, and a class of overflow caused by hidden text in unpositioned scrollers.
* **Limitations.** The JSON is not signed; transaction links depend on the explorer's index; printing is the browser's, not a server-side PDF (none is claimed).

### Phase 07: security hardening, reliability and the production gate: **Passed with documented limitations**

* **Objectives.** Re-read the contract, make the escrow visible and the reads reliable, harden transaction handling and the frontend, measure performance and accessibility, run every regression, gate and (with the owner's confirmation) deploy.
* **Implemented.** A second reading of the contract against the directive's twenty areas (**no defect, no change**); the token's roles re-read from the chain (the administrator is one externally owned account that can grant the burn role; today's holder is a vault that burns only its caller's own tokens); a guarded multi-node read layer with failover and an escrow cross-check that shows **no verdict** when nodes contradict each other; a solvency card with snapshot block, chain time, data availability and deficit guidance; plain messages for all 24 contract errors and the token's own; lazy dashboard tabs; accessibility fixes; three new test files and four new browser block groups.
* **Files.** Implementation commit `f8b0919` (about 50 files, mostly tests and scripts); the record `docs/HACKATHON_PHASE_07.md`.
* **Decisions.** The deployed contract is kept; the fallback nodes are QIE's own and are named in the CSP; a contradiction is never resolved by choosing; a failed read is never an empty one; no pause or emergency control exists.
* **Tests and results.** 456 unit tests; **414 of 414** browser checks; **318 of 318** responsive; contract coverage 100%; mutation 29 of 29 in full; Slither unchanged; bytecode 5 of 5; `npm audit --omit=dev` clean; mainnet read-only evidence 14 of 14, pages 16 of 16, accessibility 16 of 16, judge walk 17 of 17; headers and routes on the preview. Defects found and fixed: the failover mistook a test node's revert for an outage, three pages had no h1 in their fault state, one landmark name was duplicated, a mainnet check script was stale, and **programme discovery, wallet roles and the phone navigation had no tests** (now 29 unit tests with 12 injected bugs caught, and browser blocks D1 to D3).
* **Limitations.** Not deployed to production (the owner's confirmation); the final interface's write paths were run on the local chain, not on mainnet; the fallback nodes are not independent of each other; finality untested; `'unsafe-inline'` scripts; no audit.

### Phase 08: submission, positioning and final review: **Passed with documented limitations**

* **Objectives.** A submission the owner can review and send: README, judge guide, differentiation, demonstration script, pitch, roadmap, submission text against the official rules, an honest assessment, hygiene, and this report.
* **Implemented.** `README.md` rewritten to the directive's 22 points with screenshots of the final build; `JUDGE.md` (a three-minute read-only path, checked by `scripts/verify-judge-path.js`, 17 of 17); `docs/DIFFERENTIATION.md` (sources read on 29 Nov, milestone funding not claimed as new); `docs/DEMO_SCRIPT.md`, `docs/PITCH.md`, `docs/ROADMAP.md`; `docs/HACKATHON_SUBMISSION.md` written against the **official rules** read from the site (deadline 23:59 CET on 30 Nov; weights 30/25/15/15/15, not the directive's 2025 four-category split; half of any prize depends on traction after the deadline); `LICENSE` (MIT); 33 real screenshots; `docs/HACKATHON_PHASE_08.md` with the assessment.
* **Decisions.** Nothing is submitted and no representation is made for the owner; one track is recommended (Commerce & Real World) and the owner chooses; the team and contribution text is left to the owner; scores are self-assessed and given with ranges.
* **Tests.** Every link in the documents was checked (relative links 0 broken; external links: all reachable except four routes that exist only in the new build, which resolve once it is deployed); the judge walk passes on real data.
* **Limitations.** The demo video, the team presentation and the team text do not exist; the live site shows the earlier build until the owner deploys.

## C. Design verification

Screenshots from the final build, taken by `scripts/shots-final.js`. **Real mainnet data** (programme #3 and the live chain, read-only, no wallet) is in `docs/screens/mainnet/`; **test data** (a seeded local chain with stand-in wallets, used only for what needs a connected wallet) is in `docs/screens/local/`, and every file there starts with `local-test`.

### Real QIE Mainnet data (`docs/screens/mainnet/`, read-only, programme #3 unless noted)

| | |
|---|---|
| ![Landing page, desktop](screens/mainnet/01-landing-desktop.png) **Landing page, desktop.** The instrument replays mainnet programme #1 from the chain's records, labelled a rehearsal | ![Landing page, mobile](screens/mainnet/02-landing-mobile.png) **Landing page, mobile** |
| ![Programme explorer](screens/mainnet/03-programme-explorer.png) **Programme explorer** (every programme on the contract, with its coverage statement) | ![Application overview without a wallet](screens/mainnet/17-application-no-wallet.png) **Application overview with no wallet** (a connected workspace is in the test-data set below) |
| ![Creation wizard, first stage](screens/mainnet/16-wizard-first-stage.png) **Programme creation wizard**, first stage (the review stage needs a wallet: see the test-data set) | ![Programme dashboard](screens/mainnet/04-programme-dashboard.png) **Programme dashboard**: scoreboard, escrow, the next action |
| ![Merchant activation ledger](screens/mainnet/05-activation-ledger.png) **Merchant activation ledger**: each wallet's two qualifying payments with their transactions | ![Milestones: claim and refund](screens/mainnet/06-milestones-claim-refund.png) **Milestones**: tier 1 claimed, tier 2 refunded, with the explorer transactions |
| ![Integrity interface](screens/mainnet/07-integrity.png) **Integrity interface**: one payer behind all five payments, said plainly | ![Economic exposure simulator](screens/mainnet/08-economic-simulator.png) **Economic exposure simulator** |
| ![Merchant workspace, read-only](screens/mainnet/12-merchant-workspace-readonly.png) **Merchant workspace** without a wallet | ![Payment receipt](screens/mainnet/11-payment-receipt-mobile.png) **Payment receipt** (a real paid invoice, mobile) with its transaction link |
| ![Evidence report](screens/mainnet/09-evidence-report.png) **Evidence report** | ![Policy verification](screens/mainnet/10-evidence-report-policy.png) **Policy verification**: the hash recomputed in the browser, outcome *match* |
| ![Security page with nodes and solvency](screens/mainnet/13-security-and-solvency.png) **Security**: the live configuration check, the three nodes and the escrow's solvency | ![Developer integration](screens/mainnet/14-developer-integration.png) **Developer integration** |
| ![Evidence and reports](screens/mainnet/15-evidence-and-reports.png) **Evidence and reports**: every programme's report and the file checker | ![Dashboard, mobile](screens/mainnet/20-programme-dashboard-mobile.png) **Programme dashboard, mobile** |
| ![Error state: programme does not exist](screens/mainnet/18-error-programme-missing.png) **Error state**: a programme that does not exist | ![Error state: invoice does not exist](screens/mainnet/19-error-invoice-missing.png) **Error state**: an invoice that does not exist (mobile) |

### Test data (`docs/screens/local/`, a seeded local chain with stand-in wallets; the test-network banner is visible on each)

| | |
|---|---|
| ![Application overview, funder wallet](screens/local/local-test-01-application-overview.png) **Application overview** with a funder wallet connected | ![My programmes](screens/local/local-test-02-my-programmes.png) **My programmes** with roles |
| ![Empty state](screens/local/local-test-03-empty-state.png) **Empty state**: a wallet with no part in any programme | ![Merchant workspace, connected](screens/local/local-test-04-merchant-workspace.png) **Merchant workspace**, an enrolled wallet connected |
| ![Checkout, ready to pay](screens/local/local-test-05-checkout-ready-mobile.png) **Customer checkout**, ready to approve and pay (mobile) | ![Checkout, wrong wallet](screens/local/local-test-06-checkout-wrong-wallet-mobile.png) **Checkout** with a wallet that may not pay (an enrolled merchant) |
| ![Wizard, cohort stage](screens/local/local-test-11-wizard-cohort.png) **Creation wizard**, cohort stage | ![Wizard, review stage](screens/local/local-test-12-wizard-review.png) **Creation wizard**, the plain-language review |
| ![Dashboard with invoice spam](screens/local/local-test-07-programme-spam-cohort.png) **A programme with 228 spam invoices**: bounded and said to be | ![50-wallet cohort](screens/local/local-test-08-stress-programme-50-wallets.png) **A 50-wallet cohort** with very large amounts |
| ![Evidence report, test data](screens/local/local-test-09-evidence-report-pilot.png) **Evidence report** on the pilot programme | ![Integrity, test data](screens/local/local-test-10-integrity-pilot.png) **Integrity** on the pilot programme |
| ![Solvency deficit](screens/local/local-test-13-solvency-deficit.png) **Escrow deficit**, made on the test chain by moving one token out of the contract: what a real shortfall would show | |

## D. Financial verification

| Item | Verification |
| --- | --- |
| **Contract configuration** | `0x5f76…a471` on chain 1990, deployed at block 12,204,931 (2,353,426 gas); the settlement token QUSDC is an immutable constructor argument (`TOKEN()` returns `0x3F43…5DA5`); no owner, administrator, pause, upgrade path or fee; roster 3 to 50; rewards and minimum stored as `uint128`. **`scripts/verify-bytecode.js` 5 of 5 on 29 Nov 2026**: the deployed runtime code is the compiled source of this repository outside the nine immutable slots, each slot holds the QUSDC address, and the compiler metadata hash is identical |
| **Programme funding** | Programme #3: the funder approved exactly 0.05 QUSDC and created the programme in one transaction ([`0x09ede304…`](https://mainnet.qie.digital/tx/0x09ede304dbcdada8ce9313e4d18d9121bd12aa470fb11612e5fb457d7efd5c3b), [`0xfbcd0a7e…`](https://mainnet.qie.digital/tx/0xfbcd0a7efd5e1ea4dfcffb0b8cb7725b30f5eda859971ca127459486e76455bd)); `escrow()` then read deposited 50,000 base units, all locked. A deposit that arrives short or long is refused (`UnexpectedDepositReceived`, fee-on-transfer tests); the browser suite checks the approval is for exactly the deposit and not unlimited |
| **Merchant payments** | Each of the three merchants received exactly 0.01 QUSDC from the customer wallet, checked against token balances before and after (`docs/MAINNET_E2E.md`) |
| **Activation** | Merchant 1 paid at 11:37:10 UTC and again at 11:40:07 (177 s against a required 120, [`0x37a6d71f…`](https://mainnet.qie.digital/tx/0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa)); merchant 2 after 170 s ([`0xf3a8844a…`](https://mainnet.qie.digital/tx/0xf3a8844a786d961a8d0208b95b27147e93bf3fdfd8055b83407f96413bdf122c)). The evidence check reads `getMerchant` and `getInvoice` independently and equals the page (14 of 14, 29 Nov 2026) |
| **Milestone claim** | Tier 1 (2 activated wallets) earned; [`0x9481df25…`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e) paid the builder exactly 0.02 QUSDC |
| **Refund** | After the window, [`0xabccaf49…`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f) returned the unearned tier 2, exactly 0.03 QUSDC, to the funder; escrow 0 |
| **Solvency** | Read on 29 Nov 2026 at block 12,249,826 on three QIE nodes that agreed: the contract holds 0 and records 0 as owed, surplus 0 (all three programmes are concluded). Tested with scripted nodes (agree, one source, contradiction, none), against a real contract at every stage of a programme (`Lifecycle`), and in the browser with a real deficit made on the test chain |
| **Money in the exports** | Every token quantity in the JSON is a decimal string of base units; a programme with a minimum of 10^30 base units round-trips exactly (`Report.test.ts`) |
| **Remaining financial risks** | (1) The settlement token's administrator can give any address the power to burn escrowed tokens; Footfall can show a shortfall and cannot prevent one. (2) The contract is self-reviewed and not independently audited. (3) Payouts rely on the token and do not check the balance delta. (4) The window may start in the past, deliberately. (5) A programme's value rests on the rule, which cannot tell a real sale from a staged one; the simulator and the integrity page price and report that risk without removing it |

## E. Security verification

| Item | Verification (29 Nov 2026) |
| --- | --- |
| **Contract tests** | `Footfall.test.ts` 46 (adversarial cases and invariants, hostile and fee-on-transfer tokens), `Review.test.ts` 7 (the renewed review: integer boundaries, stranded tokens, payer rules), `Lifecycle.test.ts` 11, `Policy.test.ts` 6 and the rest of `npm test`: **456 passing, 1 pending** (the pending one needs a live service). **Coverage of `Footfall.sol` by its own 46 tests: 100% of statements, branches, functions and lines** |
| **Fuzz testing** | A differential fuzz against a reference model written from the specification, 30 seeds, in `npm test`; seven invariants (balances equal the model's, liabilities equal what is still unmet or earned, each wallet activates once, a tier cannot be both earned and refunded, and so on) |
| **Mutation testing** | **All 30 mutants re-run in full: 29 of 29 behaviour-changing mutants killed by each of two suites**; the 30th is a documented equivalent mutant. Verdicts are identical to the committed report |
| **Static analysis** | Slither 0.11.6: 7 informational or low results (timestamp comparisons used by design, cyclomatic complexity, a naming convention); **no high or medium**; the same findings as the earlier run |
| **Dependency security** | `npm audit --omit=dev`: **0 vulnerabilities** in what ships. The full audit lists 46 (26 low, 12 moderate, 8 high) inside the Hardhat toolchain, which is not shipped and runs on trusted input |
| **Browser security** | The browser suite checks the Content-Security-Policy and the other headers, that a connection to an unnamed origin and a foreign script are refused by the policy itself, that the app refuses to be framed, and that only the app, the named QIE nodes and the name stand-in are contacted. A search finds no `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `document.write`; untrusted text is only ever rendered as text; every external link is a constant with `rel="noreferrer"`. **One weakness, unchanged and documented: `script-src` keeps `'unsafe-inline'`** |
| **Secret scanning** | No tracked file is named like a key store or `.env`; no private-key assignment, PEM block or mnemonic in the tracked tree or in any of the 31 commits. `.env` and `.keys.local.json` are git-ignored and were not read in this run |
| **Wallet handling** | The page never holds a key or seed; accounts are requested only on a user action; the account and network are re-checked immediately before every wallet request and a stale one is refused in words with nothing sent; a declined request says nothing was sent and leaves the control usable; an unknown outcome disables the send button and never invites a second send |
| **RPC failure handling** | A guard (right chain before a node is believed; a lagging fallback refused), failover with bounded attempts (a revert is an answer, a failed read is never an empty one) and a cross-check of the escrow at one block (agreed, one source, **contradiction: no verdict**, unavailable): `Rpc.test.ts` 20 and browser blocks P1 to P5 with two real nodes |
| **Data coverage protections** | Discovery says how much of the contract it read; history that is incomplete is stated and the figures that depend on it are marked as lower bounds; an index that could not be asked is never reported as "no payments"; reads are bounded (200 programmes, 25 invoices per console, 20 payers for the funding lookup) and a 228-invoice programme costs 47 RPC calls |
| **Unresolved security findings** | None that threatens funds in the contract. Standing items: no independent audit; the token's administrator; fallback nodes not independent and finality untested; `'unsafe-inline'` scripts; the first node's freshness is not checked automatically (`docs/KNOWN_LIMITS.md`); no QIE Wallet, real-phone or screen-reader testing |

## F. Product completeness

What each participant actually experiences in the final build, and what is still manual or missing.

| Role | The experience | Manual, incomplete or missing |
| --- | --- | --- |
| **Funder** | Opens the wizard from a preset, enters the builder, pastes or imports the cohort (each line gets its own verdict), sets the minimum, interval, window and two tiers, sees the exposure of those terms and a plain-language review (what the contract cannot do, the token's administrator, the timing), acknowledges them, approves **exactly** the deposit and creates the programme. The app reads the programme back and compares its policy hash before it says it worked. The dashboard shows status, activation, escrow and the next action; after the end anyone can refund what was not earned, to the funder only | The funder must obtain the merchants' wallet addresses and invite them (links are generated; delivery is theirs); merchant consent signatures are optional and off-chain; QUSDC must be obtained elsewhere (an external route is linked, QIEDEX is not integrated); no notifications, e-mail or webhooks |
| **Builder** | Sees which tiers are earned and what can be claimed; a claim sends the reward to the builder whoever triggers it | The builder is not notified; there is no automated claiming; if the builder has no QIE for gas a third party can claim for them |
| **Merchant** | Opens the invitation or the merchant workspace, sees whether its wallet is enrolled, creates an invoice at or above the minimum, gets a payment link and a QR code, and sees its own activation and receipts | Sharing the link is manual; one merchant console per programme; no point-of-sale integration beyond the link and the documented contract calls |
| **Customer** | Opens the link on a phone, sees who they pay, how much and on which network, approves exactly that amount and pays; gets a receipt with the transaction link. Refusals say why before anything is sent (a merchant or the builder cannot pay, a short balance, the wrong network) | Needs a wallet and QUSDC; no card or fiat path; the receipt is a page, not an emailed document |
| **Reviewer** | Needs no wallet. Opens the programme, the evidence report (hash recomputed, six exact money figures, each wallet's two qualifying payments with their transactions), the integrity page, the exports and the file checker; can verify independently with the explorer, the example reader or the verification scripts | The JSON is not signed; transaction links depend on the explorer's index; reports are per programme, with no cross-programme portfolio view |

**Not built, and not claimed anywhere in the product:** an indexer or backend, multi-programme analytics, notifications, an enterprise permission system, KYC, fiat on-ramp, QIEDEX or QIE Safe integration, a server-side PDF.

## G. QIE integration

| Integration | Implemented | Actual verification | External dependency | Remaining limitation |
| --- | --- | --- | --- | --- |
| **QIE Mainnet** | Chain 1990, RPC, explorer, contract and token configured per build; a live check compares the chain id, the contract's code, the token and its decimals with what the chain reports; any other chain shows a "test network" banner on every page; a mainnet build whose check fails shows a banner and says not to send anything | Read-only against mainnet (14 of 14 evidence checks, page checks, the Security page); unit tests with a scripted RPC; browser checks on the banners | QIE's public RPC nodes (`rpc1` first; `rpc5` and `rpc2` as guarded fallbacks) | The nodes are all QIE's own; their agreement is not independent verification; finality was not tested |
| **QUSDC** | Settles every payment and deposit; amounts are exact base units; deposits and payments are checked by balance delta | Three mainnet programmes through the contract (the last through the web interface, 41 of 41 checks, every movement compared with token balances); the token's source and roles re-read from the explorer and the chain on 28 Nov 2026 | The token's own administration | One externally owned account can give any address the power to burn escrowed tokens; payouts do not check the balance delta (they rely on the token) |
| **QIE Wallet** | Discovered through EIP-6963 (`me.qiewallet`) and `window.qie`; explicit per-wallet connect, switch account, switch network, rejection, stale-account and stale-network refusals | A stand-in that implements the documented behaviour, in the browser suite | The wallet itself | **Not tested inside QIE Wallet**, in the extension or on a device |
| **QIE ID** | Names resolved in both directions for readability (a one-way claim is reported as one), shown beside the address and never instead of it; looked up only on request, one public address at a time | Unit and browser tests with a stand-in; the real service's responses were read in Phase 05 and again in the mainnet UI run (13 answered, 0 failed) | QIE's public read-only lookup service | A convenience, not identity proof; if the service is down nothing else changes |
| **QIE explorer** | The index supplies history, transaction links and the funding lookup; the verified source is linked | Mainnet runs read 6 explorer answers and 0 RPC log scans; the contract's source is verified and matched | The explorer's index | One index; contract state never depends on it, and incomplete history is reported as incomplete |
| **QIEDEX** | **Not integrated.** No router or quote interface was documented; an external route to obtain QUSDC is linked | n/a | n/a | Funders obtain QUSDC elsewhere |
| **QIE Safe** | **Not integrated.** Safe's canonical contracts are not deployed on QIE Mainnet at their standard addresses; contract wallets that can call the contract work, tested with a smart-wallet mock | `SmartWallets` tests | n/a | Multisig-funded programmes need a verified Safe deployment first |
| **Oracles** | Not used | n/a | n/a | n/a |

## H. Commercial assessment

* **Primary customer.** The growth or ecosystem team of a payments-oriented chain or network that pays integrators for merchants going live.
* **Initial commercial use case.** One narrow programme: pay a merchant-acquisition builder when a fixed cohort of merchants has been paid twice, a day or more apart, with the money committed first and the evidence public. `docs/PILOT_PROPOSAL.md` proposes it at 30 QUSDC over 14 days (six to ten merchants, a 24-hour interval, a 5 QUSDC minimum, 10 QUSDC for three activated wallets and a further 20 for six).
* **Differentiation.** Not milestone funding itself (`docs/DIFFERENTIATION.md` says it is not new): the settlement contract as the verifier of an observable milestone, a hash-bound fixed cohort and rule, money committed before the outcome, public recomputable evidence, an exposure simulator and an integrity page that says what the rule does not prove. The alternatives are better at anything that is not a payment, at judgement, at breadth and at maturity.
* **Adoption strategy.** One small, fully supported pilot with one ecosystem team, its evidence report published with consent whatever it says; then two or three further ecosystems with a stablecoin and a merchant-payment story, each needing its own deployment and review. **Until the first pilot produces data, Footfall has a verified mechanism and a usable interface and no customer.**
* **Revenue hypotheses (none tested, no prices).** Managed programme subscriptions; enterprise evidence and reporting; analytics across programmes; custom checkout integrations; managed operations; and, in a later contract version only, an optional disbursement fee. The deployed contract takes no fee and will not be changed to add one.
* **Proposed pilot.** As above. A proposal, labelled as one: nobody has agreed to it and no organisation is implied to endorse it.
* **Remaining commercial assumptions.** That a growth team will move a real grant onto a fixed rule; that the rule's evidence is persuasive to the people who approve budgets; that builders accept being paid on the rule; that merchants will take payments through the contract's checkout; that the collusion risk can be priced acceptably; that an independent review will find nothing that forces a redeployment. None has been tested with a counterparty.

## I. Submission readiness

| Item | Status |
| --- | --- |
| **Final pitch** | `docs/PITCH.md` (five minutes, for an ecosystem growth manager; no market size, projection or customer) |
| **Submission documentation** | `docs/HACKATHON_SUBMISSION.md` (every field, the rules quoted, requirement-by-requirement status, a recommended track), `docs/DIFFERENTIATION.md` |
| **Judge walkthrough** | `JUDGE.md`; its walk is automated and passes 17 of 17 on real data |
| **Demonstration script** | `docs/DEMO_SCRIPT.md` (three minutes, mainnet programme #3, read-only, with fallbacks and what not to say) |
| **Links** | Repository https://github.com/Bibidee/footfall; application https://the-footfall.vercel.app (earlier build until deployed); preview of the reviewed build https://footfall-ocd3m66x3-bibidees-projects.vercel.app; contract [`0x5f76…a471`](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471?tab=contract) |
| **Mainnet evidence** | Programme #3's nine key transactions (README, `JUDGE.md`, `docs/MAINNET_E2E.md`); the evidence report and its checks |

**Mandatory requirements, against the official list:**

| Requirement | Status |
| --- | --- |
| Mainnet deployment | Met |
| Open-source smart contracts | Met (MIT, source verified) |
| Public repository | Met |
| Live public app | **Met only once the owner deploys**: the live site serves the previous build, which lacks the report, integrity, simulator, explorer and Security pages |
| Documentation | Met |
| **Demo video** | **Not produced** (owner) |
| **Team presentation** | **Not produced** (owner) |
| Track; team and contribution text; the form | The owner's |

**Actual readiness assessment.** The product, the evidence and the documents are ready. **The submission is not ready** until the owner (1) authorises the production deployment, (2) records the video, (3) prepares the presentation, (4) writes the team and contribution text, and (5) chooses the track and submits. On my own scoring against the official weights the entry sits around **6.6 of 10** (a range of 5.9 to 7.5), held back by the absence of any external user, the missing audit, the narrow mechanism and the missing video; the table and reasoning are in `docs/HACKATHON_PHASE_08.md`.

## J. Unresolved issues

**Credentials still required.** None for the repository, the tests or the read-only checks. The deployment keys and the rehearsal wallets' keys are in git-ignored local files (`.env`, `.keys.local.json`) that were not read, printed or committed in this run. A further mainnet transaction needs the owner to authorise those wallets.

**Financial authorisations still required.** None were requested and no funds were spent or transactions broadcast in Phases 01 to 08. If the owner wants the **write paths of the final interface** shown on mainnet (the last such run, programme #3 on 27 Nov 2026, used the interface from before Phase 02), the smallest useful rehearsal is described in `docs/HACKATHON_PHASE_07.md` section 13: six wallets, at most 0.1 QUSDC and about 0.05 QIE of gas, labelled a rehearsal.

**Deployment actions not completed.** **The production site has not been updated**: it serves `b436f11`. Deploying this run's commits means pushing `main`, which deploys production at once through the Vercel Git integration; that push needs the owner's explicit confirmation naming the commit (`docs/HACKATHON_PHASE_07.md` section 12). `main` has therefore **not been pushed** by this run: the development branch was updated with each verified phase (fast-forward only), and the reviewed build is live on its preview deployment, against which every read-only check was run.

**External integrations unavailable.** QIEDEX (no documented router or quote interface), QIE Safe (the canonical Safe contracts are not on QIE Mainnet at their standard addresses), QIE oracles (not applicable), and QIE Wallet itself (no device or extension was available to this environment).

**Tests not executed.** Inside QIE Wallet; on real phones; with screen readers or other assistive technology; from more than one location; on any browser other than Chromium; a mainnet run of the final interface's write paths; an independent audit. **WCAG compliance is not claimed.**

**Security limitations.** (1) The contract is self-reviewed, not independently audited. (2) The settlement token's administrator, one externally owned account, can give any address the power to burn tokens held by any other address, escrow included; today's holder of that power cannot. (3) The fallback nodes are all QIE's own, finality was not tested, and the escrow figures lag the head by two blocks on purpose. (4) `script-src` keeps `'unsafe-inline'` (Next.js bootstrap scripts). (5) 46 advisories in the Hardhat toolchain, not shipped; `npm audit --omit=dev` finds none. (6) Payouts (`claim`, `refund`) rely on the token and do not check the balance delta. (7) The rule cannot tell a real sale from a staged one.

**Product limitations.** No external user; no indexer (history depends on the explorer's index); discovery is bounded to the newest 200 programmes and says so; the JSON export is not signed; no notifications, portfolio analytics or fiat path; one chain, one token, one rule; the integrity thresholds are readable defaults, not calibrated; QIE ID names are a convenience.

**Process notes the owner should know.** One older commit in the history was authored with the owner's personal e-mail address instead of the GitHub no-reply address (31 commits, 30 with the no-reply address); history was not rewritten. `docs/design/RESOURCES.md` credits the third-party design skills and references that informed the interface; it names tools, not an author of the work. The `LICENSE` file is new.

**Recommended owner actions, in order.** (1) Read `JUDGE.md` and `docs/HACKATHON_SUBMISSION.md`. (2) Authorise the production deployment (push `main`) for the commit named in section A, then run `node scripts/verify-live.js` and `node scripts/verify-mainnet-ui.js` against the live site. (3) Record the demo video from `docs/DEMO_SCRIPT.md` on mainnet programme #3 and prepare the presentation from `docs/PITCH.md`. (4) Write the team and contribution text honestly and be ready to explain the architecture. (5) Choose the track and submit before **23:59 CET on 30 Nov 2026**. (6) After the deadline, pursue a real pilot (`docs/PILOT_PROPOSAL.md`): half of any prize depends on traction in 90 days, and artificial volume would be reported by the integrity page.
