# Footfall

**Pay for activation, not for wallet counts.**

**Live: https://the-footfall.vercel.app** (QIE mainnet, read-only to visitors until a wallet is connected; `docs/DEPLOYMENT.md`)

A sponsor-funded, non-upgradeable on-chain activation grant for QIE commerce dApps. A funder fixes a cohort of merchant wallets and a payment policy before any activity. The builder is paid only when the contract itself records enough of those merchants being paid twice, a set time apart. No oracle, attester, worker, owner or upgrade path sits between the evidence and the payout.

![Programme dashboard](docs/design/screens/pages/programme-pilot-desktop.png)

## Status

- Contract, tests, deployment script and TypeScript helper: implemented. **Self-reviewed with tools, not independently audited** (`docs/AUDIT.md`): Slither clean of high and medium findings, 30-seed differential fuzzing against a reference model, 29 of 29 injected bugs caught by each of two test suites, 100% coverage. An independent review is still required before any deposit above pilot size.
- **Deployed and source-verified on QIE mainnet** (chain 1990): `0x5f76accd3f22a8d94e5b34f00858646717c6a471` (`deployments/qie-1990.json`).
- Funded **rehearsal** programmes on mainnet, all with wallets the builder controls and a 2-minute interval, so rehearsals and not traction: #1 by script (`deployments/pilot-qie-1990.json`), #2 and #3 **entirely through the production web interface** in a real browser (`docs/MAINNET_E2E.md`: fund, invoice, pay, repeat, activate, claim, refund; every money movement checked against token balances).
- Web app (`web/`): interface, bounded data loading, security headers with a Content-Security-Policy, and QIE ID names implemented; the interface on this branch is the Sequencer (136 browser checks pass against its production build; it is not deployed yet, the live site still serves the previous design). **Live on Vercel** at https://the-footfall.vercel.app (default `vercel.app` domain, no custom domain): the deployed bundle is the one the public source builds to (24 of 24 content-hashed files identical to a clean build of the commit), the host applies every security header on every route (26 checks), and the pages match an independent read of programme #1 on the chain (16 checks); `docs/DEPLOYMENT.md`. React's rare fallback to client rendering (about 1 page load in 100) is fixed on the live site (0 of 650 stress loads); the page content now needs JavaScript (`docs/KNOWN_LIMITS.md`). No transaction has been signed through the deployed origin yet.

## Layout
| Path | Purpose |
| --- | --- |
| `contracts/Footfall.sol` | The contract (Solidity 0.8.28, OpenZeppelin 5.x `SafeERC20`, `ReentrancyGuard`) |
| `contracts/mocks/` | Test-only tokens: standard 6-decimal, fee-on-transfer, hostile re-entrant |
| `test/Footfall.test.ts` | Adversarial contract tests and invariants (46) |
| `test/Fuzz.test.ts` | Differential and invariant fuzzing against a reference model written from the specification (30 seeds) |
| `test/History.test.ts`, `test/QieId.test.ts` | The web data layer (bounded reads, explorer-first history, fallbacks) and QIE ID names |
| `helper/` | viem integration helper: typed ABI, simulate-before-send, explicit gas, readable revert reasons, bounded log paging |
| `web/` | Next.js 15 + TypeScript + Tailwind 4 client: landing, create programme, programme dashboard, merchant console, checkout, integrate. An npm workspace with its own `package.json`, so it deploys from this directory (it imports the shared helper from `../helper`) |
| `scripts/` | Deploy and mainnet runner, local seeding, browser tests (`e2e-ui`), mutation check, mainnet UI end-to-end, screenshots, performance |
| `docs/` | `AUDIT.md`, `SECURITY.md`, `PERFORMANCE.md`, `MAINNET_E2E.md`, `DEPLOYMENT.md`, policy encoding, known limits, progress; `docs/audit/` raw evidence (Slither, mutation, coverage, gas); `docs/design/` design system, resources, motion, critique, test report, screenshots |
| `PRODUCT.md`, `DESIGN.md`, `.interface-design/` | Product and design context for design tooling |

## Commands
```
npm ci
npm run verify             # compile + solhint + typecheck (contracts and web) + 160 tests + production web build
npm run web:dev            # UI (set the NEXT_PUBLIC_* variables from web/.env.example)
npm run e2e                # seeded local chain + dev server + 134 browser checks (Playwright, axe, keyboard, reduced motion, network, CSP, scale, QIE ID)
./scripts/dev-seeded.sh prod && E2E_PROD=1 SEED=/tmp/seed-ui.json node scripts/e2e-ui.js    # the same, against the production build (136 checks)
SEED=/tmp/seed-ui.json node scripts/perf-ui.js     # production performance numbers (after dev-seeded.sh prod)
npm run coverage           # solidity-coverage on the unit suite (100% of Footfall.sol)
npm run fuzz               # 30-seed differential fuzz (FUZZ_SEEDS=6 for a quick run)
npm run mutation           # inject 30 bugs, expect both suites to fail (about 25 minutes)
npm run audit:prod         # npm audit for what ships (0 vulnerabilities)
node scripts/mainnet-ui-e2e.js   # SPENDS real QUSDC on mainnet: a full programme through the production UI (see docs/MAINNET_E2E.md)
node scripts/verify-mainnet-ui.js  # read-only UI check against mainnet (see docs/design/TEST_REPORT.md); BASE=<url> points it at a deployment
node scripts/verify-bytecode.js     # read-only: the code on mainnet is this repository's compiled source (after npm run compile; see docs/AUDIT.md)
BASE=https://the-footfall.vercel.app N=200 node scripts/hydration-stress.js   # how often React falls back to client rendering when scripts arrive unevenly (docs/KNOWN_LIMITS.md)
BASE=https://the-footfall.vercel.app node scripts/verify-live.js   # read-only checks of the deployed site: headers on every route, CSP in a browser, caching, privacy, bad input, phone (see docs/DEPLOYMENT.md)
npm run check:qie          # read-only QIE mainnet checks (chain id, QUSDC, eth_getLogs ranges)
npm run deploy:qie         # needs DEPLOYER_PRIVATE_KEY in .env (never commit it)
```
Copy `.env.example` to `.env` for scripts. Hardhat downloads the Solidity compiler from `binaries.soliditylang.org`.

## Evidence at a glance
| Claim | Number | Where |
| --- | --- | --- |
| Contract coverage | 100% statements, branches, functions, lines | `docs/audit/coverage.txt` |
| Differential fuzz | 30 seeds x 140 actions, 207 activations, 72 claims, 108 refunds, every boundary second drilled | `docs/AUDIT.md` |
| Mutation testing | 29 of 29 behaviour-changing mutants killed by the unit suite and by the fuzz suite, separately | `docs/audit/mutation-report.md` |
| `payInvoice` gas | at most 152,625, independent of invoice count | `docs/audit/gas-report.txt` |
| Reads under invoice spam | 321 -> 46 RPC calls to open a programme with 228 invoices; `getInvoice` reads 228 -> 4 | `docs/PERFORMANCE.md` |
| First-load JavaScript | landing 328 -> 200 kB, programme 272 -> 224 kB | `docs/PERFORMANCE.md` |
| Production dependencies | `npm audit --omit=dev`: 0 vulnerabilities | `docs/SECURITY.md` |
| Mainnet, through the UI | programme #2: 40 of 40 checks; programme #3 (final build): 41 of 41 checks | `docs/MAINNET_E2E.md` |
| Live deployment | 26 of 26 header, policy, caching, privacy and input checks; 16 of 16 content checks against the chain; deployed files identical to a clean build of the commit | `docs/DEPLOYMENT.md` |

## The interface
**The Sequencer.** A programme is a small instrument. Every enrolled wallet is a track, the programme window is cut into steps, a payment lights the pad it falls on, the dashed cable is the repeat interval, and a second payment after it lights a ringed jade LED: the wallet has activated. Two displays show what the contract did with the money. On the landing page the instrument replays programme #1 from the chain's own records, and two knobs (the repeat interval and the minimum payment) ask what the same recorded payments would have done under another policy; the answer is computed in the browser, labelled "What if · not on chain", and written nowhere. The programme page draws its ledger with the same tracks, with the two qualifying receipts under each row. Receipts are torn-edge slips with the transaction link. Design system: `DESIGN.md` and `docs/design/DESIGN_SYSTEM.md`; how it was chosen: `docs/design/DIRECTION.md`. Resources used: `docs/design/RESOURCES.md`. Motion: `docs/design/MOTION_REVIEW.md`. Critique and audit: `docs/design/CRITIQUE_AND_AUDIT.md`. Test evidence: `docs/design/TEST_REPORT.md`.

| Landing (the instrument, on a seeded local chain) | Checkout on a phone |
| --- | --- |
| ![Landing](docs/design/screens/pages/landing-desktop.png) | ![Checkout](docs/design/screens/pages/checkout-paid-mobile.png) |

### Phase 3 screens
Real data: the first image is a wallet's receipts on programme #3 on QIE mainnet (fund, invoice, pay, repeat, activate, claim, refund, all through this interface); the second is a QIE ID shown beside its address, returned by QIE's live lookup service. Local chain: a programme under invoice spam (the dashboard stays bounded and says what it is not drawing) and the receipt that stays after a claim.

| Mainnet programme #3: one wallet's two qualifying receipts | A QIE ID beside the full address (live QIE service) |
| --- | --- |
| ![Mainnet evidence](docs/design/screens/phase3/mainnet-programme-evidence.png) | ![QIE ID](docs/design/screens/phase3/local-qie-id-evidence.png) |

| Under invoice spam: 200 unpaid invoices, one wallet paid 26 times | The receipt stays after a claim |
| --- | --- |
| ![Spam dashboard](docs/design/screens/phase3/local-spam-dashboard.png) | ![Claim receipt](docs/design/screens/phase3/local-claim-receipt.png) |

## Contract summary
`createProgram(policy, roster, tiers)` -> `createInvoice(programId, amount, refHash)` -> `payInvoice(programId, invoiceId)` -> `claim(programId, tier)` / `refund(programId, tier)`. Tiers are numbered 1 and 2. Custom errors (for example `WalletNotEnrolled`) are mapped to plain language by `explainError` in `helper/`.

## Network facts measured on 27 Nov 2026
* Chain id 1990 at `https://rpc1mainnet.qie.digital`; QUSDC has 6 decimals; the RPC allows browser origins (CORS `*`) and JSON-RPC batching.
* Blocks arrive every 3.6 s. `eth_getLogs` honours topic filters (including a list of alternatives for the event), succeeds over 10,000 blocks (about 1.7 s), fails at 20,000, and **answers an empty list, not an error and not a clamp, when `toBlock` is past the latest block** (so always clamp it to the head); 20 such windows in one batch exceed a 10-second client timeout. Historical `eth_call` works. The explorer's log API (`/api?module=logs&action=getLogs`) answers over any range in about a second, allows browser origins, filters by indexed topics, returns at most 1,000 logs oldest first and ignores paging parameters; the app uses it for history only (`docs/PERFORMANCE.md`).
* QIE runs a public, read-only wallet MCP server (`https://mcp.qie.digital/mcp`, CORS `*`, stateless). Its `qie_reverse_lookup` tool returns a QIE ID for an address (verified live: `qie.qie`); the app shows it for readability only (`docs/SECURITY.md`).
* **The public RPC under-estimates gas** (a QUSDC transfer and `createProgram` ran out of gas with the estimated limit); the helper sets explicit limits.
* The RPC executes PUSH0; the contract is nevertheless compiled for the `paris` EVM.
* QUSDC is OpenZeppelin ERC-20 + AccessControl with a role-gated `burn(from, amount)`; keep deposits small (`docs/KNOWN_LIMITS.md`).
