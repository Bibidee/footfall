# Footfall

**Pay for activation, not for wallet counts.**

Footfall is a sponsor-funded, non-upgradeable contract on **QIE Mainnet** that pays a builder only when enrolled merchants are recorded, by the contract itself, as having been paid **twice, a set time apart**. The funder fixes the merchant cohort and the rule before anything happens, deposits the whole grant at creation, and the part that is not earned goes back. There is no owner, administrator, oracle, upgrade path or fee.

![Footfall landing page: the instrument replays mainnet programme #1 from the chain's own records](docs/screens/mainnet/01-landing-desktop.png)
<sub>Real mainnet data. The page replays programme #1, a labelled rehearsal, from the chain's records.</sub>

| | |
|---|---|
| **Live application** | https://the-footfall.vercel.app (serves the earlier Sequencer build until `main` is deployed; the build described here is previewed at https://footfall-ocd3m66x3-bibidees-projects.vercel.app: see `docs/HACKATHON_PHASE_07.md` section 12) |
| **Contract** (QIE Mainnet, chain 1990, source verified) | [`0x5f76accd3f22a8d94e5b34f00858646717c6a471`](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471?tab=contract) |
| **Settlement token** | QUSDC [`0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`](https://mainnet.qie.digital/address/0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5), 6 decimals |
| **Judge guide** (three minutes, read-only) | [`JUDGE.md`](JUDGE.md) |
| **Hackathon** | QIE Hackathon 3.0 (mainnet edition); submission pack: [`docs/HACKATHON_SUBMISSION.md`](docs/HACKATHON_SUBMISSION.md) |
| **Licence** | MIT ([`LICENSE`](LICENSE)) |

> **What is real, and what is not.** Three programmes have been created, run and settled on mainnet. All were **rehearsals** run with wallets the builder controls (a two-minute repeat interval, deposits of 0.5, 0.05 and 0.05 QUSDC): they prove the mechanism on the real chain and are **not traction**. No external user has used Footfall. The contract is **self-reviewed with tools and not independently audited**, so keep deposits to a small pilot ([`docs/AUDIT.md`](docs/AUDIT.md), [`docs/KNOWN_LIMITS.md`](docs/KNOWN_LIMITS.md)).

## The problem

Ecosystem teams pay builders to bring merchants on, and release the money on a report: "we onboarded forty merchants". Wallet counts are easy to inflate or misread, checking by hand does not repeat, and holding the money until a review ends puts the cash-flow risk on the builder.

## The solution

A funder fixes, before any activity, a **cohort of merchant wallets** and **one rule**: a wallet counts once two invoices it created have been paid through the contract, each at least a minimum amount, the second at least a set time after the first. The grant is in escrow from the first block. The builder is paid when enough wallets have counted; the unearned part returns to the funder after the end. Anyone can trigger the payout and the refund, and neither can go anywhere else.

Milestone-based funding is not new, and Footfall does not claim it is ([`docs/DIFFERENTIATION.md`](docs/DIFFERENTIATION.md) says where Gitcoin, Questbook, Karma, incentive programmes and crypto-invoicing products are better). What is specific here: **the contract itself is the verifier** of a milestone it can observe (a payment); the cohort and rule are bound to the chain by a hash anyone can recompute; the money is committed before the outcome; the evidence is public, exportable and checkable; and the product shows what it costs to cheat and what its own rule does not prove.

## Screens

Real mainnet data from programme #3 unless a caption says test data. Taken from the final build by [`scripts/shots-final.js`](scripts/shots-final.js).

| | |
|---|---|
| ![Programme dashboard](docs/screens/mainnet/04-programme-dashboard.png) **Programme dashboard**: status, activation, escrow, the next action | ![Activation ledger](docs/screens/mainnet/05-activation-ledger.png) **Activation ledger**: each wallet's two qualifying payments, with transactions |
| ![Evidence report](docs/screens/mainnet/09-evidence-report.png) **Evidence report**: policy hash recomputed in the browser, exports | ![Integrity](docs/screens/mainnet/07-integrity.png) **Integrity**: what the payments show, and what they do not |
| ![Simulator](docs/screens/mainnet/08-economic-simulator.png) **Exposure simulator**: the cheapest way to force each tier | ![Security and solvency](docs/screens/mainnet/13-security-and-solvency.png) **Security**: live checks, nodes, escrow solvency |

More: the programme explorer, milestones with the claim and refund, the receipt a customer sees, the developer page, error states and the pages that need a wallet (labelled **test data**) are in [`docs/screens/`](docs/screens/).

## How it works

1. **Funder** fills the guided wizard (builder, cohort, minimum payment, repeat interval, tiers, rewards), sees the exposure of those terms, approves **exactly** the deposit and creates the programme. The app reads it back and checks its policy hash before it says it worked.
2. **Merchants** (enrolled wallets) create an invoice and share a payment link or QR code.
3. **Customers** open the link, see who they pay, how much and on which network, and pay in QUSDC through the contract. The merchant receives exactly that amount.
4. The contract records each payment. A **second paid invoice at least the interval after the first activates the wallet**. Nobody attests.
5. When enough wallets have activated, a **tier is earned**; anyone can call `claim` and the reward goes to the builder.
6. After the end, **unearned tiers are refunded** to the funder by anyone.
7. **Reviewers** open the evidence report: the terms, the recomputed policy hash, the money, each wallet's record, exports (JSON, CSV, print) and a checker for a file somebody sent.

| Role | What they can do |
|---|---|
| Funder | Create and fund programmes; refund what was not earned; read every report |
| Builder | Receives earned tiers (claimable by anyone) |
| Merchant | Create invoices, share links, see their own activation |
| Customer | Pay an invoice in QUSDC; keep the receipt |
| Reviewer | Inspect any programme with **no wallet**: report, integrity page, exports, checker |

## Key capabilities

* **Guided creation** validated against the contract (400 generated programmes: 0 disagreements), with a plain-language review and merchant consent links.
* **Programme dashboard**: scoreboard, activation ledger, milestones, cohort, integrity, policy, reports; wallet-specific workspaces for funders and merchants.
* **Economic exposure simulator**: cumulative and marginal reward against the cheapest way to force a tier (`2 × minimum × threshold`, paid to the merchants).
* **Integrity observations** (repeat payers, same-source funding, concentration, timing) with numerators, denominators and coverage, and **no score and no verdict**.
* **Evidence**: public report, JSON (`footfall.evidence/1`, exact decimal strings), activation and payment CSV, print route, file checker, a read-only example reader ([`examples/read-evidence.ts`](examples/read-evidence.ts)).
* **Escrow solvency monitor**: holdings against recorded obligations at one block, checked across nodes; no verdict if nodes contradict each other; a deficit is shown as one.
* **Reliability**: guarded RPC fallback, uncertain-transaction handling that never invites a second send, exact approvals, simulation before every write.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser: Next.js app, no backend, no database, no key"]
    UI["Pages: landing, explorer, wizard, dashboard,<br/>merchant, checkout, simulator, integrity, report"]
    LIB["Data layer: bounded reads, analytics, integrity engine,<br/>policy-hash check, evidence export"]
    UI --> LIB
  end
  W["QIE Wallet or any EIP-1193 wallet<br/>(signs; the page holds no key)"]
  RPC["QIE RPC nodes<br/>rpc1 first; rpc5, rpc2 as guarded fallbacks"]
  IDX["QIE explorer index<br/>(history only)"]
  QID["QIE ID lookup<br/>(names, on request)"]
  subgraph Chain["QIE Mainnet, chain 1990"]
    FF["Footfall<br/>non-upgradeable, no admin, no fee"]
    Q["QUSDC"]
    FF -- "transferFrom / transfer" --> Q
  end
  LIB -- "reads, simulation" --> RPC
  LIB -- "history" --> IDX
  LIB -- "names" --> QID
  UI -- "sign and send" --> W --> RPC
  RPC --- Chain
```

All state that matters is in the contract; every page is a read of it. The only outside parties a visitor's browser contacts are the app's host, the QIE RPC nodes, the explorer's index and QIE's name lookup, each named in the Content-Security-Policy.

## QIE ecosystem integration

| Component | What is implemented | How it was verified | Limit |
|---|---|---|---|
| **QIE Mainnet** | Chain 1990, RPC, explorer; a live check compares the build's chain, contract, token and decimals with what the chain reports; any other chain shows a "test network" banner | Read-only against mainnet; unit and browser tests | |
| **QUSDC** | Settles every payment; exact amounts checked by balance delta | Three programmes on mainnet; token source and roles re-read on 28 Nov 2026 | The token's administrator is one externally owned account ([`docs/KNOWN_LIMITS.md`](docs/KNOWN_LIMITS.md)) |
| **QIE Wallet** | Detected through EIP-6963 and `window.qie`; explicit connect, switch account and network, rejection and account-change handling | A stand-in that implements the documented behaviour | **Not tested inside QIE Wallet itself** |
| **QIE ID** | Names resolved both ways for readability, beside the address and never instead of it | Against QIE's real read-only service and stand-in tests | Names are a convenience, not identity proof |
| **QIE explorer** | History index, transaction and address links, verified source | Mainnet runs (explorer answers, no RPC log scans) | History is one index; state does not depend on it |
| **QIEDEX** | **Not integrated** (no router or quote interface was documented); an external route is linked | | |
| **QIE Safe** | **Not integrated** (Safe's canonical contracts are not deployed on QIE Mainnet at their standard addresses) | | |
| **Oracles** | Not used | | |

## Mainnet evidence (programme #3, a rehearsal)

Created, run and settled **entirely through this interface** on 27 Nov 2026; 41 of 41 checks, every money movement compared with token balances ([`docs/MAINNET_E2E.md`](docs/MAINNET_E2E.md)).

| Step | Transaction |
|---|---|
| Approve exactly 0.05 QUSDC | [`0x09ede304…fd5c3b`](https://mainnet.qie.digital/tx/0x09ede304dbcdada8ce9313e4d18d9121bd12aa470fb11612e5fb457d7efd5c3b) |
| Create and fund | [`0xfbcd0a7e…6455bd`](https://mainnet.qie.digital/tx/0xfbcd0a7efd5e1ea4dfcffb0b8cb7725b30f5eda859971ca127459486e76455bd) |
| First payments | [`0x3a1b7700…13d975`](https://mainnet.qie.digital/tx/0x3a1b77002195deeb6f5a78a987bd01953d15f2ccadde1c9ebd9473e2f413d975), [`0x97c47dbe…5ec043`](https://mainnet.qie.digital/tx/0x97c47dbec367547e41bd82134e6ebd6c767da77bb55b862033d0fa88255ec043), [`0xe839fe86…7286bf`](https://mainnet.qie.digital/tx/0xe839fe86ef5e7c5805226793227ea1ad7431729f718cb746dc4c18ea0e7286bf) |
| **Activating payments** | [`0x37a6d71f…c212aa`](https://mainnet.qie.digital/tx/0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa) (177 s after the first, 120 required), [`0xf3a8844a…df122c`](https://mainnet.qie.digital/tx/0xf3a8844a786d961a8d0208b95b27147e93bf3fdfd8055b83407f96413bdf122c) (170 s) |
| Claim (0.02 QUSDC to the builder) | [`0x9481df25…580e1e`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e) |
| Refund (0.03 QUSDC to the funder) | [`0xabccaf49…200e0f`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f) |

Check it without trusting the app: the policy hash is `0x475a5ecf4351639a7c61c1eee69b85989d6274d99da8a291d27951dfa246de04`; `node scripts/verify-mainnet-evidence.js` compares the evidence report with an independent read of the chain (14 of 14 on 29 Nov 2026).

## Verified results

| What | Result |
|---|---|
| Contract, differential fuzz, library and data-layer tests (`npm test`) | **456 passing**, 1 pending (the live QIE ID service check, which needs `LIVE=1`) |
| Contract coverage by its own 46 tests | `Footfall.sol`: 100% of statements, branches, functions and lines |
| Mutation check (30 mutants, re-run in full) | **29 of 29 behaviour-changing mutants killed by each of two suites**; the 30th is an equivalent mutant |
| Static analysis (Slither 0.11.6) | 7 informational or low results; no high or medium |
| Browser suite (Chromium, seeded local chain, two RPC nodes, 31 accessibility scans) | **414 of 414** |
| Responsive layout (29 routes and states at six widths, 360 to 1920 px) | **318 of 318** |
| Mainnet, read-only: evidence report against an independent read of programme #3 | **14 of 14** |
| Mainnet, read-only: pages against an independent read of programme #1 | **16 of 16** |
| Mainnet, read-only: accessibility scan of 16 pages with real data | 16 of 16 pages with no serious or critical finding |
| Deployed bytecode against the source | 5 of 5 |
| `npm audit --omit=dev` | 0 vulnerabilities |

Commands and details: [`docs/HACKATHON_PHASE_07.md`](docs/HACKATHON_PHASE_07.md) section 10 and [`docs/HACKATHON_FINAL_REPORT.md`](docs/HACKATHON_FINAL_REPORT.md). Not tested: inside QIE Wallet, on real phones, with screen readers; no independent audit.

## Security assumptions and known limits

* **Trust:** the contract has no administrator, owner, pause or upgrade path and takes no fee; terms are fixed by a hash; payouts go only to the fixed builder and funder. A defect needs a new deployment.
* **Settlement token:** Footfall's immutability does not remove the token's risk. QUSDC's administrator can give any address the power to burn tokens held by any other address, escrow included; today's only holder of that power burns only its caller's own tokens (re-verified 28 Nov 2026). The solvency card reports a shortfall if one ever occurs; nothing in Footfall can prevent it.
* **What the rule does not prove:** a unique business, a real sale, or a payer independent of the builder. The simulator prices that risk and the integrity page reports observations; neither removes it.
* **Not independently audited.** **Not tested:** inside QIE Wallet, on real phones, with screen readers. Finality was not tested; fallback nodes are all QIE's own.
* Details: [`docs/SECURITY.md`](docs/SECURITY.md), [`docs/KNOWN_LIMITS.md`](docs/KNOWN_LIMITS.md), [`docs/AUDIT.md`](docs/AUDIT.md), [`docs/HACKATHON_PHASE_07.md`](docs/HACKATHON_PHASE_07.md).

## Run it yourself

Needs Node 22 and npm.

```bash
npm ci
npm run compile && npm test                     # contract, differential fuzz, data layer, helper, RPC layer
npm run web:build                               # production build (typechecks)
```

**Read mainnet from your machine** (read-only; no wallet, no key):

```bash
set -a; . web/.env.example; set +a              # the mainnet configuration
npx next build web && npx next start web -p 3001
```

**A seeded local chain** (hardhat node, seeded programmes, the app on :3000) and the browser suite:

```bash
./scripts/dev-seeded.sh dev                     # or: prod
npm run e2e                                     # starts its own chain and servers; needs Playwright installed globally (npm i -g playwright; playwright install chromium)
SEED=/tmp/seed-ui.json node scripts/responsive-check.js   # 29 routes and states at six widths (run after dev-seeded.sh)
```

**Verify mainnet evidence** (no key): `node scripts/verify-mainnet-evidence.js`, `npx ts-node examples/read-evidence.ts --programme 3 --from-block 12209000`, `node scripts/verify-mainnet-ui.js`.

### Environment configuration

All public, none secret ([`web/.env.example`](web/.env.example)): `NEXT_PUBLIC_CHAIN_ID` (1990), `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_RPC_FALLBACK_URLS` (comma-separated; empty switches fallbacks off), `NEXT_PUBLIC_EXPLORER_URL`, `NEXT_PUBLIC_EXPLORER_API_URL`, `NEXT_PUBLIC_QIE_ID_URL` (empty switches name lookups off), `NEXT_PUBLIC_FOOTFALL_ADDRESS`, `NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK`, `NEXT_PUBLIC_TOKEN_SYMBOL`, `NEXT_PUBLIC_FEATURED_PROGRAM_ID`. The build refuses malformed values, and every host the app may contact is written into the Content-Security-Policy at build time. Deployment keys (`.env`, used only by Hardhat) are git-ignored; see [`.env.example`](.env.example).

## Technical stack

Solidity 0.8.28 (EVM `paris`, OpenZeppelin 5 `SafeERC20` and `ReentrancyGuard`), Hardhat, TypeScript, viem; Next.js 15 (App Router), React 19, Tailwind 4, Radix primitives, self-hosted fonts; Playwright and axe-core for the browser suite. No backend, database, analytics or third-party script.

## Commercial roadmap

Planned, none of it built ([`docs/ROADMAP.md`](docs/ROADMAP.md)): independent merchant and funder validation, a pilot with a real ecosystem team ([`docs/PILOT_PROPOSAL.md`](docs/PILOT_PROPOSAL.md): 30 QUSDC, 14 days; a proposal nobody has agreed to), native wallet testing and an independent contract review in the first 30 to 90 days; further evidence mechanisms as new reviewed contract versions after that. Revenue hypotheses carry no tested prices ([`docs/COMMERCIAL_STRATEGY.md`](docs/COMMERCIAL_STRATEGY.md)); the pitch is [`docs/PITCH.md`](docs/PITCH.md).

## Documentation

| | |
|---|---|
| Judges and reviewers | [`JUDGE.md`](JUDGE.md), [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md), [`docs/HACKATHON_SUBMISSION.md`](docs/HACKATHON_SUBMISSION.md), [`docs/HACKATHON_FINAL_REPORT.md`](docs/HACKATHON_FINAL_REPORT.md) |
| Product and commercial | [`docs/DIFFERENTIATION.md`](docs/DIFFERENTIATION.md), [`docs/PITCH.md`](docs/PITCH.md), [`docs/ROADMAP.md`](docs/ROADMAP.md), [`docs/COMMERCIAL_STRATEGY.md`](docs/COMMERCIAL_STRATEGY.md), [`docs/PILOT_PROPOSAL.md`](docs/PILOT_PROPOSAL.md), [`docs/ONBOARDING.md`](docs/ONBOARDING.md) |
| Contract and security | [`docs/AUDIT.md`](docs/AUDIT.md), [`docs/SECURITY.md`](docs/SECURITY.md), [`docs/KNOWN_LIMITS.md`](docs/KNOWN_LIMITS.md), [`docs/POLICY_ENCODING.md`](docs/POLICY_ENCODING.md), [`docs/audit/`](docs/audit/) |
| Evidence | [`docs/MAINNET_E2E.md`](docs/MAINNET_E2E.md), [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md), [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md), [`docs/design/TEST_REPORT.md`](docs/design/TEST_REPORT.md) |
| Phase records | [`docs/HACKATHON_PHASE_01.md`](docs/HACKATHON_PHASE_01.md) to [`08`](docs/HACKATHON_PHASE_08.md), [`docs/PROGRESS.md`](docs/PROGRESS.md) |
| Design | [`DESIGN.md`](DESIGN.md), [`PRODUCT.md`](PRODUCT.md), [`docs/design/`](docs/design/) |
