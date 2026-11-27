# Footfall

**Pay for activation, not for wallet counts.**

A sponsor-funded, non-upgradeable on-chain activation grant for QIE commerce dApps. A funder fixes a cohort of merchant wallets and a payment policy before any activity. The builder is paid only when the contract itself records enough of those merchants being paid twice, a set time apart. No oracle, attester, worker, owner or upgrade path sits between the evidence and the payout.

![Programme dashboard](docs/design/screens/pages/programme-pilot-desktop.png)

## Status

- Contract, tests, deployment script and TypeScript helper: implemented. Not audited.
- **Deployed and source-verified on QIE mainnet** (chain 1990): `0x5f76accd3f22a8d94e5b34f00858646717c6a471` (`deployments/qie-1990.json`).
- A funded **rehearsal** programme ran end to end on mainnet (`deployments/pilot-qie-1990.json`): 2 of 3 enrolled wallets activated, tier 1 claimed (0.2 QUSDC), tier 2 refunded (0.3 QUSDC). It used wallets the builder controls and a 2-minute interval. It is a rehearsal, not traction.
- Web app (`web/`): premium interface implemented and verified locally and read-only against mainnet. **Not deployed anywhere.**

## Layout
| Path | Purpose |
| --- | --- |
| `contracts/Footfall.sol` | The contract (Solidity 0.8.28, OpenZeppelin 5.x `SafeERC20`, `ReentrancyGuard`) |
| `contracts/mocks/` | Test-only tokens: standard 6-decimal, fee-on-transfer, hostile re-entrant |
| `test/Footfall.test.ts` | Adversarial contract tests and invariants (43) |
| `helper/` | viem integration helper: typed ABI, simulate-before-send, explicit gas, readable revert reasons, bounded log paging |
| `web/` | Next.js 15 + TypeScript + Tailwind 4 client: landing, create programme, programme dashboard, merchant console, checkout, integrate |
| `scripts/` | Deploy and mainnet runner, local seeding, browser tests (`e2e-ui`), screenshots, performance, mainnet UI verification |
| `docs/` | Policy encoding, known limits, progress; `docs/design/` design system, resources, motion, critique, test report, screenshots |
| `PRODUCT.md`, `DESIGN.md`, `.interface-design/` | Product and design context for design tooling |

## Commands
```
npm install
npm run verify             # compile + solhint + typecheck + 43 contract tests + production web build
npm run web:dev            # UI (set the NEXT_PUBLIC_* variables from web/.env.example)
./scripts/e2e-ui.sh        # seeded local chain + dev server + 65 browser checks (Playwright, axe, keyboard, reduced motion, network)
./scripts/dev-seeded.sh prod && SEED=/tmp/seed-ui.json node scripts/perf-ui.js     # production build + performance numbers
node scripts/verify-mainnet-ui.js                                                  # read-only UI check against mainnet (see docs/design/TEST_REPORT.md)
npm run check:qie          # read-only QIE mainnet checks (chain id, QUSDC, eth_getLogs ranges)
npm run deploy:qie         # needs DEPLOYER_PRIVATE_KEY in .env (never commit it)
```
Copy `.env.example` to `.env` for scripts. Hardhat downloads the Solidity compiler from `binaries.soliditylang.org`.

## The interface
**The Tally.** The product's idea (a merchant paid twice, a set time apart) is the layout: every enrolled wallet is a row on a shared time axis, payments are marks, the dashed bar is the repeat interval, and a hi-vis band shows money that is earned and claimable. Receipts are torn-edge slips with the transaction link. Design system: `docs/design/DESIGN_SYSTEM.md`. Resources used: `docs/design/RESOURCES.md`. Motion: `docs/design/MOTION_REVIEW.md`. Critique and audit: `docs/design/CRITIQUE_AND_AUDIT.md`. Test evidence: `docs/design/TEST_REPORT.md`.

| Landing (live ledger) | Checkout on a phone |
| --- | --- |
| ![Landing](docs/design/screens/pages/landing-desktop.png) | ![Checkout](docs/design/screens/pages/checkout-paid-mobile.png) |

## Contract summary
`createProgram(policy, roster, tiers)` -> `createInvoice(programId, amount, refHash)` -> `payInvoice(programId, invoiceId)` -> `claim(programId, tier)` / `refund(programId, tier)`. Tiers are numbered 1 and 2. Custom errors (for example `WalletNotEnrolled`) are mapped to plain language by `explainError` in `helper/`.

## Network facts measured on 27 Nov 2026
* Chain id 1990 at `https://rpc1mainnet.qie.digital`; QUSDC has 6 decimals; the RPC allows browser origins (CORS `*`) and JSON-RPC batching.
* `eth_getLogs` succeeds over 10,000 blocks and fails at 50,000; the helper pages at 10,000.
* **The public RPC under-estimates gas** (a QUSDC transfer and `createProgram` ran out of gas with the estimated limit); the helper sets explicit limits.
* The RPC executes PUSH0; the contract is nevertheless compiled for the `paris` EVM.
* QUSDC is OpenZeppelin ERC-20 + AccessControl with a role-gated `burn(from, amount)`; keep deposits small (`docs/KNOWN_LIMITS.md`).
