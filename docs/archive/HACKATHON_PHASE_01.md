# Phase 01: repository, deployment and engineering baseline

> **Historical record (phase 01).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 28 Nov 2026 (container clock), before any of the directive's new work. Everything marked **executed** was run on the commit named in the table; everything marked **historical** comes from earlier sessions and was not re-run.

## 1. Repository state

| Item | Value |
| --- | --- |
| Local path | `/home/user/footfall` |
| Remote | `origin` = `https://github.com/Bibidee/footfall` (fetch and push) |
| Branches (local and remote) | the working branch (24 commits ahead of `main`), and `main` |
| `main` at the start of the phase | `92f2444` "Initial commit": one file, `README.md` |
| Working branch head | `617c604` "Record the Sequencer in the design system, the test report and the progress log" |
| Relationship | `main` is an ancestor of the working branch (`git rev-list --left-right --count main...HEAD` = `0 24`), so integration is a fast-forward and loses nothing |
| Default GitHub branch | `main` (the repository root on the default branch lists only `README.md`) |
| Pull requests | none (open or closed) |
| Uncommitted or untracked files | none |
| Secrets | none tracked: `.env` and `.keys.local.json` are ignored; the only tracked env files are `.env.example` and `web/.env.example`; a scan of tracked content for private-key-shaped strings found nothing |

This was the critical submission-readiness defect named in the directive: the whole implementation lived on a secondary branch and the default branch held only a README.

## 2. Main-branch integration strategy

1. Confirmed the working branch is the intended version: it is the line of work that produced the deployed contract, the production deployment and the Sequencer interface the owner approved on 28 Nov 2026.
2. Rollback points recorded before any change (section 8).
3. A fast-forward merge (`git merge --ff-only`) of the working branch into `main`, so every legitimate commit and its authorship is preserved; no history is rewritten and nothing is force-pushed.
4. This document is committed to `main` as the first new commit.
5. The working branch is **kept** (it contains no unmerged work after the fast-forward, but deleting it needs the owner's authorisation).
6. The owner's instruction for this run is to work on `main`; that is the authorisation for pushing it.

## 3. Deployment state

| Item | Value |
| --- | --- |
| Chain | QIE Mainnet, chain id **1990** (read from the RPC) |
| Contract | `0x5f76accd3f22a8d94e5b34f00858646717c6a471` |
| Contract code | 10,543 bytes. **Executed** `scripts/verify-bytecode.js`: 5 of 5 checks pass: the runtime code equals the compiled `contracts/Footfall.sol` of this repository outside the nine immutable slots, every immutable slot holds the QUSDC address, and the compiler metadata hash (source and settings) is identical |
| Contract source | `contracts/Footfall.sol` has one commit in history (`a330631`); it has not changed since it was tested |
| Settlement token | QUSDC `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`, 6 decimals; `TOKEN()` on the contract returns the same address |
| Programmes on chain (block 12,239,115) | 3 (`programCount`), all concluded: #1 deposited 0.5 (claimed 0.2, refunded 0.3), #2 and #3 deposited 0.05 each (claimed 0.02, refunded 0.03); activated wallets 2 of 3 in each |
| `totalOpenLiabilities` | 0; the contract's QUSDC balance is 0; surplus 0 (read at the same block) |
| Production (Vercel project `footfall`, `prj_DlqoJGlFw8c38teM4X4AMqdEtYng`, team `team_pKfdrya4cjr2BRoIv6tDUQOz`) | deployment `dpl_Cqw9Er58V4aBrTZLERy7UNifXYA2`, built from `9fc9652` (the pre-Sequencer interface), READY |
| Canonical production address | `https://the-footfall.vercel.app` (documented in `docs/DEPLOYMENT.md`); `https://footfall-dusky.vercel.app` is the project's original address. **Executed:** both return byte-identical HTML and the same page chunk, so both serve one deployment |
| Deployed Git revision | `9fc9652` (from the deployment's Git metadata); the Sequencer was previewed on `footfall-209x6x1cm-bibidees-projects.vercel.app` (`617c604`) but never promoted |
| Deployment protection | off (previews are public); no password or SSO protection |
| **Git integration** | `main` is the Vercel production branch: **every push to `main` builds and deploys production** (observed: pushing `d316ba3` created `dpl_Cugh4PrdnmExeJ9M5uv4oeQhpD9i`, `target: production`). Pushes to other branches create public previews. From here on, `main` is pushed only at verified phase boundaries |

## 4. Architecture

* **Contract** (`contracts/Footfall.sol`, 427 lines): non-upgradeable, ownerless; fixed funder and beneficiary; a roster of 3 to 50 wallets; invoices created by enrolled merchants and paid by outside wallets through the contract; a wallet activates when two invoices it created are paid a set time apart; two reward tiers; permissionless `claim` (to the fixed beneficiary) and `refund` (to the fixed funder after the end); exact balance-delta checks on every token movement; a reentrancy guard; public `programCount` and `totalOpenLiabilities`.
* **Helper** (`helper/`): a viem-based TypeScript client (`Footfall` class), the generated ABI, chain constants, gas floors for QIE's under-estimating RPC, and bounded log queries.
* **Web** (`web/`, Next.js 15.5 App Router, React canary for view transitions, Tailwind v4, self-hosted fonts): everything is read from the RPC (state) and the explorer's Blockscout log index (history, with an RPC fallback bounded to about 40 hours); no server of its own, no database, no cookies or storage. Wallet access is an EIP-1193 provider (`window.qie`, then `window.ethereum`).
* **Tests**: Hardhat/mocha for the contract and the pure web modules; a Playwright suite against a seeded local chain; read-only scripts for mainnet and the deployed site.
* **Interface**: the Sequencer (`DESIGN.md`).

## 5. Existing routes

`/` landing, `/create` programme creation (one long form), `/program/[id]` dashboard, `/program/[id]/merchant` merchant console, `/pay/[programId]/[invoiceId]` checkout, `/integrate` developer guide, `/_not-found` and an error boundary, `/opengraph-image.png`, `/twitter-image.png`, `/icon.svg`. There is **no** `/app`, `/programmes`, `/security`, `/program/[id]/integrity` or `/program/[id]/report`.

## 6. Existing features (to be preserved)

Programme creation with a two-step approve-and-fund; merchant enrolment by roster; merchant invoices with an opaque reference hash, a link and a QR code; two-step checkout with a receipt; repeat-payment activation; two reward tiers; permissionless claim and refund after expiry; the time-axis activation ledger with expandable receipts and deep links; a live replay of the featured programme with a what-if over the real payments; QIE ID names (read-only lookup, ASCII only, never used for a decision); wallet detection (`window.qie`, then `window.ethereum`) with account and network change handling; an economic check beside each tier; a security-header set with a Content-Security-Policy; bounded history reads that survive invoice spam.

## 7. Existing security risks and limitations (from `docs/KNOWN_LIMITS.md`, `docs/SECURITY.md`, `docs/AUDIT.md`)

* The contract is **not independently audited**; the self-review (Slither, a 30-seed differential fuzz against a reference model, mutation testing, 100% coverage) is not a substitute.
* QUSDC has a `VAULT_ROLE` holder who can burn tokens from any address without allowance, and `DEFAULT_ADMIN_ROLE` can grant it. That could burn tokens held in escrow. Footfall cannot prevent it. **Corrected in Phase 07** (`docs/archive/HACKATHON_PHASE_07.md` section 4, read from the chain on 28 Nov 2026): today's `VAULT_ROLE` holder is a vault contract that burns only its caller's own tokens, so it cannot burn the escrow; the risk is that the administrator, one externally owned account, can give that role to any address.
* The mechanism proves payment-policy compliance by enrolled wallets, not unique people, real sales or independent counterparties; collusion and reimbursement are not eliminated.
* The economic check compares each tier's reward with a per-tier payment volume; it ignores that tier rewards accumulate (**to be corrected in Phase 04**).
* There is no way to find programmes without knowing an id, and no wallet-specific view (Phase 03).
* The window may start in the past (a documented deviation from the original specification).
* History depends on the explorer's index; the fallback covers about 40 hours.
* Page content needs JavaScript (a deliberate trade-off to stop React falling back to client rendering).
* The CSP keeps `script-src 'unsafe-inline'` (Next.js bootstrap scripts).
* Not tested: QIE Wallet inside its own browser or app (`window.qie` signing), real phones, screen readers.
* No transaction has been signed through the deployed origin; the write paths were run on mainnet through the same production build served locally.

## 8. Rollback points

| What | Value |
| --- | --- |
| Production deployment to restore | `dpl_Cqw9Er58V4aBrTZLERy7UNifXYA2` (`9fc9652`, READY, `isRollbackCandidate: true`); the one before it is `dpl_Ezs9xP4w19qKi3YF4PjLg3mXoKSd` (`00a0e1a`). Promote with `vercel promote <deployment>` or the dashboard's Instant Rollback; the contract is untouched by any web rollback |
| `main` before integration | `92f2444` |
| Last verified Sequencer commit | `617c604` |
| On-chain evidence | nothing in this work writes to the chain; programmes #1 to #3 and their transactions are untouched |

## 9. Tests actually executed in this phase (28 Nov 2026, on `617c604`)

| Check | Result |
| --- | --- |
| `npm run verify` (compile, solhint, typecheck, web typecheck, tests, production build) | passed: **160 tests passing**, 1 pending (a live QIE ID check that needs a network address); production build compiled |
| Browser suite, production build, `E2E_PROD=1` | **136 of 136** (functional flows through the real helper, keyboard, reduced motion, axe, network hosts, CSP, scale, the knobs) |
| Browser suite, dev mode | **134 of 134** |
| Hydration stress (`scripts/hydration-stress.js`, landing, scripts delayed up to 900 ms) | **0 of 150** loads fell back to client rendering |
| `scripts/verify-bytecode.js` against mainnet | **5 of 5** |
| `npm run check:qie` | chain 1990; QUSDC has code; `eth_getLogs` answers ranges of 5,000 and 10,000 blocks and **fails at 50,000 and 100,000** ("Missing or invalid parameters") |
| `npm audit --omit=dev` (root and `web/`) | 0 vulnerabilities |
| `scripts/verify-live.js` against production (`9fc9652`) | the 24 header, caching, CSP, privacy and input checks **passed**; the content check **could not run**: the script at this commit waits for the Sequencer's `data-replay` attribute, which the older production build does not have. This is a mismatch between the script and the deployed build, not a pass; it is re-run after the Sequencer is deployed |
| Performance (`scripts/perf-ui.js`, production build) | landing LCP 304-312 ms, layout shift 0.01; landing first-load JavaScript 200 kB (`docs/PERFORMANCE.md`) |

**Historical, not re-run here:** coverage (100% statements, branches, functions and lines, `docs/audit/coverage.txt`), mutation testing (29 of 29 behaviour-changing mutants killed by each of two suites, `docs/audit/mutation-report.md`), Slither, gas report, the 30-seed differential fuzz is part of `npm test` and **was** executed, and the mainnet end-to-end runs through the interface (programme #2: 40 of 40 checks; #3: 41 of 41, `docs/MAINNET_E2E.md`). The contract is byte-identical to the one those results describe (one commit; bytecode check above).

## 10. Known blockers and open items for later phases

* No QIE Wallet device or app is available to this environment, so native-wallet signing cannot be verified here (Phase 05).
* All three mainnet programmes are concluded, so there is no in-progress programme to show without a new funding transaction, which needs the owner's authorisation (amount, wallets, gas) and keys that are not in this repository (Phase 07).
* Only one RPC endpoint is configured in this repository (`https://rpc1mainnet.qie.digital`); whether QIE publishes a second, independent one has to be checked before a fallback is worth shipping (Phase 07).
* Production is the pre-Sequencer build until `main` is deployed.

## 11. Reusable components

Contract and helper unchanged; `web/lib/data.ts` (programme view), `history.ts` (bounded events), `replay.ts`, `whatif.ts`, `sequencer.ts`, `qieid.ts`, `wallet.tsx`, `tx.tsx`; the Sequencer components (`Sequencer`, `PadStrip`, `Knob`, `TierOutput`), `Ledger` (pad tracks with receipts), `MoneyStrip`, `Receipt`, `TxButton`, `Tiers`, `PolicySentence`, `FixedPolicy`, `Activity`, the UI primitives, and the tests and scripts listed above.

## 12. Implementation assumptions and owner decisions

* **The Sequencer interface stays.** The owner chose it from six sketches on 28 Nov 2026 and, when shown the directive, said it is not being changed. The directive's proposed forest/lime palette and its call to avoid condensed display type are therefore **not** applied; Phase 02 delivers the directive's structure (application shell, navigation, landing sections, states, responsive and accessibility verification) inside the Sequencer.
* Work is on `main`, with descriptive commits authored as `Bibidee <85734642+Bibidee@users.noreply.github.com>` and no tool attribution, co-author or generated-by lines.
* No private key, seed phrase or token is read, printed or committed. No transaction is broadcast and no funds are spent without the owner's explicit authorisation of the wallets, the maximum QUSDC and the maximum gas.
* Whatever is not implemented or not verified is reported as such, never as passed.

## 13. Result of integrating `main` (executed after the push)

Pushing `main` (`d316ba3`) deployed the Sequencer to production automatically as `dpl_Cugh4PrdnmExeJ9M5uv4oeQhpD9i`; both production addresses then served the same HTML.

| Check against `https://the-footfall.vercel.app` | Result |
| --- | --- |
| `scripts/verify-live.js` | **26 of 26**: security headers on every route, immutable assets, CSP refusals proven in a browser, no cookies or storage, bad input, no sideways scroll at 390 px, only the app and the three QIE origins contacted, no console errors, 0 React hydration fallbacks in 28 loads |
| `scripts/verify-mainnet-ui.js` (reads mainnet and compares the page with it) | **16 of 16** after two stale selectors were fixed: the first run failed 14 of 16 because the check counted wallet rows across both instruments on the landing page (6, not 3) and matched the tier state words case-sensitively although the interface now prints them in capitals; neither was a product defect, both are fixed in the script (`scripts/verify-mainnet-ui.js`) |

Phase 01 status: **passed**, with the limitations in sections 7 and 10.
