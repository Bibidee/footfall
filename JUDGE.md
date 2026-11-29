# Footfall: judge guide (about three minutes, no wallet, no tokens)

**One sentence.** Footfall is a sponsor-funded, non-upgradeable contract on QIE Mainnet that pays a builder only when enrolled merchants are recorded, by the contract itself, as having been paid **twice, a set time apart**, under terms fixed before anything happens.

| | |
|---|---|
| Live application | https://the-footfall.vercel.app (serves the build described here) |
| Repository | https://github.com/Bibidee/footfall (public, `main`, MIT, `LICENSE`) |
| Contract | [`0x5f76accd3f22a8d94e5b34f00858646717c6a471`](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471?tab=contract) on QIE Mainnet (chain 1990), source verified, deployed at block 12,204,931 |
| Settlement token | QUSDC [`0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`](https://mainnet.qie.digital/address/0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5) (6 decimals) |
| Track | Commerce & Real World (the recommended track; the owner makes the final choice, reasoning in `docs/HACKATHON_SUBMISSION.md`) |
| Everything below is | **read-only.** Nothing asks for a wallet, a signature or a token |

> **What is real and what is not.** The live programmes are **rehearsals**: run on mainnet through this interface with wallets the builder controls, a two-minute repeat interval and amounts of 0.01 to 0.03 QUSDC. They prove the mechanism works on the real chain. **They are not traction, and there is no external user.** The pages say so.

## The problem, the idea, and what is new

* **Problem.** Ecosystem teams pay builders to bring merchants on, and release the money on a report ("we onboarded forty merchants"). Wallet counts are easy to inflate or misread, checking by hand does not repeat, and holding the money back until a review ends puts the cash-flow risk on the builder.
* **Idea.** Fix, before anything happens, a cohort of merchant wallets and one rule: *a wallet counts once two invoices it created have been paid through the contract, each at least a minimum amount, the second at least a set time after the first.* Deposit the whole grant at creation. Pay the builder only when enough wallets have counted; the unearned part returns to the funder after the end. No owner, administrator, oracle, upgrade path or fee.
* **What is new, and what is not.** Milestone-based funding is not new (`docs/DIFFERENTIATION.md` cites Gitcoin's own description of it). The specific mechanism is: the "verifier" of the milestone is the settlement contract itself, applied to something a contract can observe (a payment), with a fixed cohort and rule bound to the chain by a recomputable hash, money committed before the outcome, a public evidence report with exports and a checker, an exposure simulator that prices the cheapest way to cheat, and an integrity page that reports observations without a score.
* **Why QIE.** Settlement is in QUSDC; payer and merchant identity can be read as QIE IDs (beside the address, never instead of it); the wallet is QIE Wallet where installed; history comes from the QIE explorer's index; and a Security page checks the live RPC, contract and token against what the chain reports. What is *not* integrated (QIEDEX, QIE Safe, QIE Oracles) and what was not tested (QIE Wallet itself) is stated in `docs/HACKATHON_PHASE_05.md`.

## The three minutes

Open each link; each page loads from the chain with no wallet. Every page names the block it was read at.

| # | Open | Look at | Why it matters |
|---|---|---|---|
| 1 | [`/`](https://the-footfall.vercel.app/) | The instrument: wallets are tracks, a payment lights a pad, a ringed jade LED means *activated*. It replays mainnet programme #1 from the chain's records. Turn the *repeat interval* knob to 2:25 and see the first wallet's second payment miss | The rule, drawn. The knob is a **what-if computed in your browser**; it is labelled *not on chain* and writes nothing |
| 2 | [`/program/3`](https://the-footfall.vercel.app/program/3) | The scoreboard, the tiers (one **Claimed**, one **Refunded**), the activation ledger: expand a wallet to see its two qualifying receipts, each with its transaction | The contract recorded the activation. Nobody attested |
| 3 | [`/program/3/report`](https://the-footfall.vercel.app/program/3/report) | **Policy hash: match.** The six money figures. Each wallet's record. The export buttons | The evidence report: every figure is read from the contract (exact) or derived from its events (and says how complete that is) |
| 4 | [`/program/3/integrity`](https://the-footfall.vercel.app/program/3/integrity) | All five payments came from **one** customer wallet, and the page says so, with the transactions. Read the box *What this shows, and what it does not* | The product reports what its own rule cannot prove |
| 5 | [`/simulator`](https://the-footfall.vercel.app/simulator) | Raise the minimum payment from 0.5 to 5: every ratio divides by ten | The price of forcing a tier, before a funder commits |
| 6 | [`/security`](https://the-footfall.vercel.app/security) | The live checks (RPC chain id, contract bytecode, token), the escrow solvency monitor, which RPC nodes answered | The app checks the chain it is talking to |
| 7 | [`/pay/3/1`](https://the-footfall.vercel.app/pay/3/1) | A paid receipt with its real transaction link | What a customer sees |
| 8 | [`/programmes`](https://the-footfall.vercel.app/programmes) | The explorer: every programme on the contract, newest first, with the status the chain's clock gives | Nothing is hidden or curated |
| 9 | [`/create`](https://the-footfall.vercel.app/create) | The guided flow: choose a preset and walk to the review. **Stop there: nothing is signed or sent without a wallet** | How a funder would start, with the exposure shown before committing |
| 10 | [`/app/reports`](https://the-footfall.vercel.app/app/reports) | Download programme #3's JSON from its report, choose it here, press *Check this file*, then *Compare with the chain*. Each line says how far it went: *Internally consistent*, *Verified*, *Unavailable* | The checker separates what it recomputed, what it compared with the chain at the report's own block, and what it could not check |

## The existing evidence: mainnet programme #3

Created, run and settled **entirely through this interface** on 27 Nov 2026 (`docs/MAINNET_E2E.md`: 41 of 41 checks, every money movement compared with token balances). Three merchants, a 2-minute interval, tier 1 for 2 activated wallets (0.02 QUSDC), tier 2 for 3 (0.03 QUSDC).

| Step | Transaction | Result |
|---|---|---|
| Funding: approve | [`0x09ede304…fd5c3b`](https://mainnet.qie.digital/tx/0x09ede304dbcdada8ce9313e4d18d9121bd12aa470fb11612e5fb457d7efd5c3b) | Funder approves exactly 0.05 QUSDC |
| Funding: create | [`0xfbcd0a7e…6455bd`](https://mainnet.qie.digital/tx/0xfbcd0a7efd5e1ea4dfcffb0b8cb7725b30f5eda859971ca127459486e76455bd) | Programme #3 created, 0.05 QUSDC escrowed, policy hash `0x475a5ecf…de04` |
| Invoice payments (first) | [`0x3a1b7700…13d975`](https://mainnet.qie.digital/tx/0x3a1b77002195deeb6f5a78a987bd01953d15f2ccadde1c9ebd9473e2f413d975), [`0x97c47dbe…5ec043`](https://mainnet.qie.digital/tx/0x97c47dbec367547e41bd82134e6ebd6c767da77bb55b862033d0fa88255ec043), [`0xe839fe86…7286bf`](https://mainnet.qie.digital/tx/0xe839fe86ef5e7c5805226793227ea1ad7431729f718cb746dc4c18ea0e7286bf) | Each merchant receives exactly 0.01 QUSDC |
| **Activation evidence** | [`0x37a6d71f…c212aa`](https://mainnet.qie.digital/tx/0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa) (invoice 4, merchant 1), [`0xf3a8844a…df122c`](https://mainnet.qie.digital/tx/0xf3a8844a786d961a8d0208b95b27147e93bf3fdfd8055b83407f96413bdf122c) (invoice 5, merchant 2) | Merchant 1 paid at 11:37:10 and again at 11:40:07: **177 s against a required 120 s**. Merchant 2: 170 s. Two wallets activated; tier 1 earned |
| Claim | [`0x9481df25…580e1e`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e) | Anyone may call it; the builder receives exactly 0.02 QUSDC |
| Refund | [`0xabccaf49…200e0f`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f) | After the window, the unearned tier 2 returns to the funder: exactly 0.03 QUSDC. Escrow is 0 |

The same record for programmes #1 and #2 is in `docs/MAINNET_E2E.md` and `docs/DEPLOYMENT.md`.

## Integrity: what the analysis shows about #3, honestly

All five payments were made by **one** wallet ([`0x3a9b7e…aF69e1`](https://mainnet.qie.digital/address/0x3a9b7e21202b9BD4aFb8eaECCf7038B1C3aF69e1), the customer wallet in `docs/MAINNET_E2E.md`), it paid all three merchants, and the two repeat payments came 177 and 170 seconds after the first ones against a required 120. That is what a rehearsal run by one person looks like, and it is what the integrity page reports (payer concentration, the timing of the repeats, the supporting transactions, and the coverage of the data). The page gives **no score and no verdict**: these observations make the evidence inspectable; they do not establish that demand is genuine.

## Verify it yourself, without trusting the app

1. **On the explorer.** Open the contract's [*Read contract*](https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471?tab=read_contract) tab and call `escrow(3)`, `getProgram(3)`, `getMerchant(3, 0xe800dBE0C17164ec88592a1B36B3BDba022882C1)`. The figures equal the report's. The policy hash is `keccak256(abi.encode(chainId, contract, programId, terms, roster))` (`docs/POLICY_ENCODING.md`).
2. **From the repository, read-only, no key.** `npm ci`, then `npx ts-node examples/read-evidence.ts --programme 3 --from-block 12209000` prints the programme, every wallet's activation record and the transaction behind each qualifying payment, from any QIE node.
3. **Compare the page with an independent read.** `BASE=https://the-footfall.vercel.app PROGRAMME=3 node scripts/verify-mainnet-evidence.js` (Playwright; behind a proxy set `HTTPS_PROXY`) reads the chain directly with viem and the contract's ABI and compares it with the report page, the JSON and CSV exports, and the file checker, including a copy with one term altered that the checker must refuse. 18 of 18 checks passed on 29 Nov 2026 against the deployed site.
4. **Check a file somebody sent you.** [`/app/reports`](https://the-footfall.vercel.app/app/reports) recomputes the hash from the terms and roster in an exported file and compares it with the chain.

## Test evidence

| What | Result |
|---|---|
| Contract, differential fuzz, library and data-layer tests (`npm test`) | **508 passing**, 1 pending (the live QIE ID service check, which needs `LIVE=1`) |
| Contract coverage by its own 46 tests | `Footfall.sol`: 100% of statements, branches, functions and lines |
| Mutation check (30 mutants, re-run in full) | **29 of 29 behaviour-changing mutants killed by each of two suites**; the 30th is an equivalent mutant |
| Static analysis (Slither 0.11.6) | 7 informational or low results; no high or medium |
| Browser suite (Chromium, seeded local chain, two RPC nodes, 31 accessibility scans) | **416 of 416** |
| Responsive layout (29 routes and states at six widths, 360 to 1920 px) | **318 of 318** |
| Mainnet, read-only: evidence report against an independent read of programme #3 | **18 of 18** |
| Mainnet, read-only: pages against an independent read of programme #1 | **16 of 16** |
| Mainnet, read-only: accessibility scan of 16 pages with real data | 16 of 16 pages with no serious or critical finding |
| Deployed bytecode against the source | 5 of 5 |
| `npm audit --omit=dev` | 0 vulnerabilities |

Commands and details: [`docs/HACKATHON_PHASE_07.md`](docs/HACKATHON_PHASE_07.md) section 10 and [`docs/HACKATHON_FINAL_REPORT.md`](docs/HACKATHON_FINAL_REPORT.md). Not tested: inside QIE Wallet, on real phones, with screen readers; no independent audit.

## Known material limitations (the full list is `docs/KNOWN_LIMITS.md`)

* **No external user.** Mechanism, not traction.
* **Not independently audited.** Self-reviewed with tools (`docs/AUDIT.md`, `docs/HACKATHON_PHASE_07.md`). Keep deposits small.
* **The settlement token's administrator** is an externally owned account that could give any address the power to burn tokens, escrow included; today's only holder of that power burns only its caller's own tokens (re-verified 28 Nov 2026, `docs/KNOWN_LIMITS.md`).
* **What the rule does not prove:** that a merchant is a separate business, that a payment was a real sale, or that the payer is independent of the builder.
* **Not tested:** inside QIE Wallet itself, on real phones, with screen readers. QIEDEX, QIE Safe and QIE Oracles are not integrated.
