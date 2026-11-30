# QIE Hackathon 3.0: submission pack

**For the owner's review. Nothing has been submitted, and nothing here may be submitted or represented to the organisers without the owner's decision.** This file contains the text for each field, the rules it was written against, and the items only the owner can complete.

## 1. The rules, read from the official site on 29 Nov 2026

Source: https://hackathon.qie.digital (the home page and the FAQ data its script carries). Quotations are exact.

| Topic | What the site says |
|---|---|
| Edition | "QIE Hackathon 3.0 · 2026 · Mainnet Edition". Opens 1 Aug 2026 |
| **Deadline** | "Submit by 23:59 CET, 30 November 2026" (the countdown is set to `2026-11-30T23:59:59+01:00`). Demo week 1 to 5 Dec, winners 10 Dec |
| **Mainnet** | "Yes. Testnet-only projects are not eligible. Judges verify contracts, transactions, deployment, and frontend connectivity on QIE Mainnet." |
| **Mandatory submission requirements** | "mainnet deployment, open-source smart contracts, live public app, public repository, demo video, documentation, and team presentation" |
| **Form fields** | "your GitHub repository, live demo URL, deployed contract address, and the hackathon track that best fits your project" |
| **Judging weights (FAQ)** | "Innovation 30%, Technical Quality 25%, User Experience 15%, Mainnet Integration 15%, and Business Potential 15%." The home page lists the criteria, without weights, as Originality & Innovation, Real-World Usefulness, Product Quality & UX, QIE Ecosystem Integration, User Adoption Potential |
| **QIE integration** | "Projects that effectively integrate with existing QIE ecosystem components will receive bonus consideration"; "Projects integrating multiple QIE components (QIE Wallet, QIE, QIE ID, QIEDEX, Oracles) receive additional scoring consideration" |
| **Prizes** | US$17,000: 1st $5,000, 2nd $3,000, 3rd $2,000; $500 for the winner of each of the five tracks; special awards (Most Traction $2,500, Community Choice $1,000, Best Student Team $1,000) |
| **Payment** | "50% paid immediately on Dec 10, 2026. Remaining 50% released after meeting 3 traction milestones in 90 days", where the milestones "include wallet growth, transaction volume, recurring users, merchants, active monthly usage, and revenue generation" |
| **Disqualification** | "Forked/Recycled Code" (code from previous hackathons or existing projects), "Copied Projects", "Simple Clones", "AI-Generated Projects" (projects "with minimal developer contribution or effort"), "No Working Demo": "Immediate Disqualification … with no appeals process" |
| **AI assistance** | "Yes, AI-assisted development is encouraged. Teams must fully understand and maintain their code and be able to explain architecture to judges." |
| **Terms of Service** (page dated 18 Nov 2026, re-read 29 Nov 2026) | Eligibility: 18 or older, a valid QIE wallet address, not an employee of QIE Blockchain or its affiliates, one submission per team. Submissions must be built on or integrate with QIE, be **original work created during the hackathon period**, include a working demo, a GitHub repository and documentation. The Terms page lists four criteria at 25% each (innovation, technical quality, impact, presentation); the site's FAQ lists five at 30/25/15/15/15. The two differ: this pack answers to both, and the owner should treat the FAQ as the more specific and the Terms as binding. Prize distribution is at the judges' sole discretion |
| Contact | info@qie.digital; the site's Telegram link |

**Two corrections to earlier assumptions.** The directive that guided this work gives a four-category 25% weighting; that is the 2025 edition's (HackerEarth). The Hackathon 3.0 site states the five weights above, and the assessment in `docs/archive/HACKATHON_FINAL_REPORT.md` uses them. And the 50% payment after "3 traction milestones in 90 days" means that **adoption evidence after the submission matters to the prize money**: see section 8.

## 2. Requirement by requirement

| Requirement | Status | Evidence | What the owner must do |
|---|---|---|---|
| Mainnet deployment | **Met** | Contract `0x5f76accd3f22a8d94e5b34f00858646717c6a471` on QIE Mainnet (chain 1990), deployed at block 12,204,931; three rehearsal programmes ([#1](https://the-footfall.vercel.app/program/1), [#2](https://the-footfall.vercel.app/program/2), [#3](https://the-footfall.vercel.app/program/3)), two of them run entirely through the web interface | none |
| Open-source smart contracts | **Met** | `contracts/Footfall.sol`, MIT, source verified and fully matched on the explorer; a `LICENSE` file is in the repository | none |
| Public repository | **Met** | https://github.com/Bibidee/footfall (public, default branch `main`) | confirm it stays public until judging ends |
| Live public app | **Met** | https://the-footfall.vercel.app, built from `main`; revision, deployment id and verification in [`RELEASE.md`](../RELEASE.md) | none: do not push to `main` again before submitting unless something is wrong, and re-run `docs/RELEASE.md`'s checks if you do |
| Documentation | **Met** | `README.md`, `JUDGE.md`, `docs/` (every phase, the audit self-review, security, known limits, onboarding, the evidence report) | none |
| **Demo video** | **Not produced** | `docs/archive/DEMO_SCRIPT.md` is the script, every screen in it exists and works read-only | **Record it.** Narration is the owner's; nothing in it needs a wallet or a transaction |
| **Team presentation** | **Not produced** | `docs/PITCH.md` is the commercial pitch and `JUDGE.md` the three-minute tour | **Present it.** Whether to use slides is the owner's choice |
| Track | Recommended below | | choose one |
| Honest team and contribution information | **Owner's to write** | section 7 | complete section 7 |

## 3. Which track

One submission enters one track (the form takes "the hackathon track that best fits your project"); nothing on the site says a project may enter several, so this assumes it cannot.

| Track (as the site words it) | Fit |
|---|---|
| **Commerce & Real World**: "merchants, subscriptions, invoicing, ticketing, and supply chains" (examples: Merchant Payments, Invoicing, POS) | **Recommended.** The product is a merchant-payment and invoicing flow (creating a payment request, a payment link and QR code, a customer checkout in QUSDC) whose purpose is to fund merchants being paid |
| Developer Infrastructure & Tooling: "SDKs, Wallet Tooling, APIs, Analytics, Explorers, Indexers, Security Tools" | Defensible: it ships a TypeScript helper, a read-only integration example, an evidence checker and an integrity analysis. An earlier planning note leaned this way; judged against the site's own descriptions, the commerce flow is what a judge will use |
| DeFi & Financial Infrastructure: "payments, treasury … tokenized finance tools" | Plausible for the escrow, weaker for the merchant flow |
| AI + Autonomous Agents; Consumer Apps & Social | Not a fit |

The track changes the $500 category prize and the framing, not the judging weights.

## 4. Text for the fields

**Product name.** Footfall

**Tagline.** Pay for activation, not for wallet counts.

**Short description (about 280 characters).** Footfall is a sponsor-funded, non-upgradeable QIE Mainnet contract that releases a grant to a builder only when the contract itself records enrolled merchants being paid twice, a set time apart. The terms are fixed in advance, the money is escrowed, and the evidence is public and recomputable.

**Project description.**

*The problem.* Ecosystem teams pay builders to bring merchants on, and release the money on a report: "we onboarded forty merchants". The report can be inflated, checking it by hand does not scale or repeat, and holding the money back until a review finishes puts the cash-flow risk on the builder.

*The solution.* A funder fixes a cohort of merchant wallets and one rule before anything happens: a wallet counts once two invoices it created have been paid through the contract, each at least a minimum amount, the second at least a set time after the first. The whole grant is deposited at creation. The builder is paid only when enough wallets have counted; the unearned part returns to the funder after the end. There is no owner, administrator, oracle or upgrade path, and the contract takes no fee.

*The innovation.* Milestone-based funding is not new and is not claimed to be (`docs/DIFFERENTIATION.md`). What is specific here is that the verifier of the milestone is the contract itself, applied to something a contract can observe (a payment), together with: a fixed cohort and rule bound to the chain by a policy hash anyone can recompute; money committed before the outcome; a public evidence report with exports and a checker for files somebody sends; an exposure simulator that prices the cheapest way to cheat each tier; and an integrity page that reports observations about the payments, with their coverage and no score. The report says what the rule does not prove.

*QIE integration.* QUSDC settles every payment; QIE ID names are resolved in both directions and shown beside (never instead of) addresses; QIE Wallet is detected through EIP-6963 and `window.qie`; the QIE explorer's index supplies history and the funding-relationship lookup; a live check compares the build's RPC, contract and token with what the chain reports. Not integrated, and not claimed: QIEDEX (no router or quote interface is documented; an external route is linked), QIE Safe (the canonical Safe contracts are not deployed on QIE Mainnet at their standard addresses), QIE Oracles. QIE Wallet was exercised only against a test shim that implements its documented behaviour (`docs/archive/HACKATHON_PHASE_05.md`).

*Mainnet deployment.* Contract `0x5f76accd3f22a8d94e5b34f00858646717c6a471`, chain 1990, source verified. Three programmes, all labelled rehearsals run with wallets the builder controls: #1 by script and #2 and #3 entirely through the web interface (41 of 41 checks on #3, every money movement compared with token balances: `docs/MAINNET_E2E.md`).

*Technical implementation.* One Solidity 0.8.28 contract (OpenZeppelin `SafeERC20`, `ReentrancyGuard`), 427 lines; a TypeScript helper on viem; a Next.js 15 application with no backend and no database, whose every read comes from the chain or the explorer's index; a guided programme wizard validated against the contract; a programme dashboard, merchant console and checkout; an exposure simulator; an integrity engine; an evidence report with JSON and CSV exports and a print route; an RPC layer that checks each node's chain and height and cross-checks the escrow's solvency at one block. Tests: see section 6.

*Real-world applicability.* The first customer would be the growth team of a payments-oriented chain or network that pays integrators for merchants going live. `docs/PILOT_PROPOSAL.md` proposes a 30-QUSDC, 14-day pilot. It is a proposal: no organisation has agreed to it.

*Business model hypothesis.* Managed programme subscriptions, evidence and reporting for enterprises, analytics, custom integrations, managed operations and, in a later contract version only, an optional disbursement fee. **No prices have been tested and no customer exists** (`docs/COMMERCIAL_STRATEGY.md`).

*Commercial roadmap.* `docs/ROADMAP.md`: independent validation and a pilot, an independent contract review and native wallet testing in the first 30 to 90 days; further evidence mechanisms as new reviewed contract versions after that. Planned, not built.

**Live application URL.** https://the-footfall.vercel.app

**GitHub repository.** https://github.com/Bibidee/footfall

**Contract explorer link.** https://mainnet.qie.digital/address/0x5f76accd3f22a8d94e5b34f00858646717c6a471?tab=contract

**Demonstration outline.** `docs/archive/DEMO_SCRIPT.md`: about three minutes, read-only, on mainnet programme #3: the problem; programme creation (stopping at the review); the exposure simulator; the merchant's payment link and the customer's receipt; the activation, with the two payments and the interval; the claim and the refund on the explorer; the evidence report; the integrity page; the commercial conclusion.

**Transaction evidence (mainnet programme #3, created, run and settled through the web interface on 27 Nov 2026).** Approve [`0x09ede304…fd5c3b`](https://mainnet.qie.digital/tx/0x09ede304dbcdada8ce9313e4d18d9121bd12aa470fb11612e5fb457d7efd5c3b); create and fund [`0xfbcd0a7e…6455bd`](https://mainnet.qie.digital/tx/0xfbcd0a7efd5e1ea4dfcffb0b8cb7725b30f5eda859971ca127459486e76455bd); activating payments [`0x37a6d71f…c212aa`](https://mainnet.qie.digital/tx/0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa) and [`0xf3a8844a…df122c`](https://mainnet.qie.digital/tx/0xf3a8844a786d961a8d0208b95b27147e93bf3fdfd8055b83407f96413bdf122c); claim [`0x9481df25…580e1e`](https://mainnet.qie.digital/tx/0x9481df25c514ce03debb0e3515bdac2ba335c96c027878fe7ee5880d79580e1e); refund [`0xabccaf49…200e0f`](https://mainnet.qie.digital/tx/0xabccaf4907f63dfca86ba336d94a4fc3f79b9e4717ef6327e1c383f02f200e0f).

**Documentation links.** `README.md`, `JUDGE.md`, `docs/RELEASE.md`, `docs/archive/HACKATHON_FINAL_REPORT.md`, `docs/archive/HACKATHON_FINAL_REMEDIATION.md`, `docs/archive/DEMO_SCRIPT.md`, `docs/PITCH.md`, `docs/KNOWN_LIMITS.md`, `docs/PILOT_PROPOSAL.md`, all under https://github.com/Bibidee/footfall.

**Fields only the owner can fill.** Team name and members, each member's contribution, the demo video URL, the team presentation, contact details, wallet address for prizes, the chosen track (recommended: Commerce & Real World).

## 5. Verification a judge can do without a wallet

Open `/program/3/report`: the policy hash is recomputed in the browser and says *match*; the six money figures equal the contract's. Then, from the repository, `node scripts/verify-mainnet-evidence.js` (compares the page with an independent read of the chain) and `npx ts-node examples/read-evidence.ts --programme 3 --from-block 12209000` (the same record from the contract alone, with the transaction behind each payment). The step-by-step version is `JUDGE.md`.

## 6. Test evidence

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

Commands and details: [`docs/archive/HACKATHON_PHASE_07.md`](HACKATHON_PHASE_07.md) section 10 and [`docs/archive/HACKATHON_FINAL_REPORT.md`](HACKATHON_FINAL_REPORT.md). Not tested: inside QIE Wallet, on real phones, with screen readers; no independent audit.

## 7. Material limitations

* **No external user.** Three rehearsal programmes with the builder's own wallets: this is mechanism, not traction.
* **Not independently audited.** Self-reviewed with tools (`docs/AUDIT.md`, `docs/archive/HACKATHON_PHASE_07.md`). Keep deposits small.
* **The settlement token's administrator** is an externally owned account that can give any address the power to burn tokens, escrow included. Today's only holder of that power burns only its caller's own tokens (`docs/KNOWN_LIMITS.md`, re-verified 28 Nov 2026).
* **What the rule does not prove**: a unique business, a real sale, or a payer independent of the builder.
* **Not tested**: inside QIE Wallet itself, on real phones, with screen readers.
* One chain, one token, one rule.

## 8. Team, contribution, and what happens after the deadline (the owner completes this)

**Team and contribution.** *To be written by the owner, accurately.* What the repository shows: it is published under the GitHub account `Bibidee`, with a history of commits from 27 to 29 Nov 2026. The hackathon's FAQ says AI-assisted development is permitted ("encouraged") and that teams "must fully understand and maintain their code and be able to explain architecture to judges", while its anti-abuse rules disqualify "AI-Generated Projects" with "minimal developer contribution or effort". Describing who designed, wrote, tested and decided what is the owner's to state, and the owner should be ready to explain the architecture: `JUDGE.md` and `docs/archive/HACKATHON_FINAL_REPORT.md` are written to support that.

**After the deadline.** Half of any prize is paid after "3 traction milestones in 90 days". Footfall's own measures of traction would be real, externally run programmes. **Do not create artificial transaction volume to meet a milestone**: the integrity page reports exactly that pattern, and `docs/PILOT_PROPOSAL.md` is the honest route to genuine usage.
