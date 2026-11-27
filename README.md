# Footfall

**Pay for activation, not for wallet counts.**

A sponsor-funded, non-upgradeable on-chain activation grant for QIE commerce dApps. A funder fixes a
cohort of merchant wallets and a payment policy before any activity. The builder is paid only when
enough of those merchants complete real, repeat checkout payments that the contract itself records.
No oracle, attester, worker, owner or upgrade path sits between the evidence and the payout.

Status: contract, tests, deployment script, TypeScript helper and web UI implemented. Not audited.
Deployed and source-verified on QIE mainnet (see `deployments/qie-1990.json`); a rehearsal programme was run end to end (`deployments/pilot-qie-1990.json`). The web app is not deployed. See `docs/PROGRESS.md` and `docs/KNOWN_LIMITS.md`.

## Layout
| Path | Purpose |
| --- | --- |
| `contracts/Footfall.sol` | The contract (Solidity 0.8.28, OpenZeppelin 5.x `SafeERC20`, `ReentrancyGuard`) |
| `contracts/mocks/` | Test-only tokens: standard 6-decimal, fee-on-transfer, hostile re-entrant |
| `test/Footfall.test.ts` | Adversarial test suite and invariants |
| `web/` | Next.js + TypeScript + Tailwind client: create programme, dashboard, merchant view, checkout, integrate (reads chain state only) |
| `helper/` | viem integration helper (`Footfall` class, typed ABI, readable revert reasons) |
| `scripts/` | `deploy.ts`, `check-qie.ts` (read-only mainnet checks), `export-abi.ts`, `integration-local.ts` |
| `docs/` | Policy encoding, known limits, progress checklist |

## Commands
```
npm install
npm run verify            # compile + lint + typecheck + tests
npm run check:qie         # read-only QIE mainnet checks (chain id, QUSDC, eth_getLogs ranges)
npx hardhat node          # then, in another shell: npm run integration:local
npm run web:dev           # UI; configure web/.env.example values as NEXT_PUBLIC_* env vars
./scripts/e2e-ui.sh       # local browser end-to-end test (hardhat node + Playwright)
npm run deploy:qie        # needs DEPLOYER_PRIVATE_KEY in .env (never commit it)
```
Copy `.env.example` to `.env`. Hardhat downloads the Solidity compiler from
`binaries.soliditylang.org`.

## Contract summary
`createProgram(policy, roster, tiers)` -> `createInvoice(programId, amount, refHash)` ->
`payInvoice(programId, invoiceId)` -> `claim(programId, tier)` / `refund(programId, tier)`.
Tiers are numbered 1 and 2. Custom errors (for example `WalletNotEnrolled`) are mapped to plain
language by `explainError` in `helper/`.

## Network facts measured on 27 Nov 2026
* Chain id 1990 at `https://rpc1mainnet.qie.digital`; QUSDC has 6 decimals.
* `eth_getLogs` succeeds over 10,000 blocks and fails at 50,000; the helper pages at 10,000.
* The RPC executes PUSH0; the contract is nevertheless compiled for the `paris` EVM.
