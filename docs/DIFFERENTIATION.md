# How Footfall differs from what already exists

Researched on 29 Nov 2026 from the products' own public pages (listed in section 8) and read as text. These are not product trials. **A statement about another product is one its own pages make, or it is marked "not described in the pages read".** No competitor limitation is asserted beyond that, and nothing here says another product cannot do something it does not describe.

## 1. The job Footfall does

Pay a builder **only when enrolled merchants have actually been paid twice, a set time apart**, with the money committed before anything happens and the rule enforced by the contract. It is outcome-based funding for one outcome: payment-based merchant activation.

## 2. What is not new

Milestone-based funding is not new, and Footfall does not claim it is. Gitcoin's own mechanism page calls it "the most widely adopted disbursement model in web3 grant programs", defines it as capital "disburse[d] in staged tranches, with each release conditional on the verified completion of predefined deliverables", says verification is done by "a reviewer, committee, or designated system", says a tranche is released "via multisig, smart contract, or grant platform infrastructure", and notes that "smart contract-based implementations can automate or record tranche releases onchain". Rewarding results after the fact is not new either (retroactive funding, below), and neither is holding grant money in a contract.

**Footfall is one implementation of that model in which the "designated system" that verifies a milestone is the settlement contract itself**, applied to a milestone that a contract can observe: a payment. The novelty, if any, is the specific mechanism and the product built around it, not the idea of paying against milestones.

## 3. Side by side

| Approach | What triggers a release | Evidence it relies on | Where the money waits (as the pages describe) | What the pages read say about status or scope |
|---|---|---|---|---|
| **Milestone grants reviewed by a committee** (Ethereum Foundation ESP and Web3 Foundation Grants are Gitcoin's examples) | A reviewer or committee approves submitted deliverables | Artifacts the grantee submits: repositories, deployed contracts, publications | "Via multisig, smart contract, or grant platform infrastructure": not necessarily in a contract before approval | Gitcoin lists its own limitations of the model: deliverable optimisation, administrative overhead, rigidity, "evaluator bottlenecks", and that "funders control tranche release" |
| **Questbook** (Arbitrum DAO grants use it, per Gitcoin) | Reviewers or delegated domain allocators approve milestones | Milestone submissions tracked on the platform | Not described in the pages read | Gitcoin: it "provides milestone tracking and public visibility into application status and tranche releases". Its own site shows "60K+ builders, 9K+ proposals, 13M+ paid out", self-reported |
| **Karma GAP** | Not a payment trigger: grantees self-report milestones and updates as on-chain attestations (Ethereum Attestation Service); "this proof will be reviewed by evaluators or community members (if your community has evaluators)" | Self-reported updates and the evaluators' review | The documentation read describes reporting, reputation and visibility, not holding or releasing funds | Its stated problems are scattered progress information, portable reputation and "grant farming" |
| **Gitcoin Grants Stack and Allo Protocol** | Allocation strategies chosen per pool (quadratic funding rounds, direct grants, RFPs, retroactive rounds) with "configurable eligibility, voting, and payout logic" | Votes, donations, applications | Funding pools in Allo's contracts | **Gitcoin's own page: "Following the wind-down of Gitcoin Labs and Grants Stack in May 2025, Allo entered maintenance mode. While active development has ceased, the smart contracts remain deployed, open-source, and forkable."** The pages read do not describe a verifier of payment activity |
| **Ecosystem incentive programmes** (Arbitrum Short-Term Incentive Program, round 1) | A DAO vote approves a protocol's application; funds then stream | Grantees "self report data, dashboards, and summarize grant performance"; 30 days of metrics before, during and after | Streamed "biweekly via Hedgey streams"; grantees "risk having their stream halted by the multisig" | "A one-time, community-created initiative to distribute up to 50 million ARB … to active protocols"; KYC with the Foundation is required to receive funds |
| **Retroactive funding** (Optimism's model, per Gitcoin) | Evaluators ("badgeholders") allocate a pool after outcomes are observable | "Adoption, usage, and contribution data" assessed by people | A pool committed in advance and allocated afterwards | "Distributes funding based on demonstrated impact rather than proposals for future work" |
| **Request Network** (crypto invoicing; the closest payment product) | A payer pays a payment link; a webhook fires on settlement | The payment | "No custodial hold": a direct payment between two parties | Payment links, a hosted payment page, cross-chain routing, webhooks, batch payouts, payer-wallet restriction, compliance-gated payments. Mainnets listed: Ethereum, Arbitrum One, Optimism, Base, Polygon, BNB Smart Chain and Tron: **QIE is not listed.** The pages read do not describe funding programmes or conditional release |
| **Footfall** | Two paid invoices of an enrolled wallet, each at least the minimum, the second at least the interval after the first, all inside the window, recorded by the contract as it settles the payment | The payments themselves, in contract state and events | **In the Footfall contract, from the moment the programme is created**; unearned tiers return to the funder after the end | One contract on QIE Mainnet, one token (QUSDC), one rule. Not independently audited. No external user yet |

## 4. What the combination gives that the table's rows do not describe

None of these is novel alone. The claim is that they come together, in one verified product, for this outcome:

1. **A fixed cohort and a fixed rule before any activity.** Funder, builder, roster and terms cannot change after creation; a policy hash binds them to the chain, the contract and the programme, and anyone can recompute it (`docs/POLICY_ENCODING.md`).
2. **The verifier is the contract.** There is no reviewer, attester or oracle between a payment and its effect on the count. Activation is what `payInvoice` records. (`test/Footfall.test.ts`, a 30-seed differential fuzz against a reference written from the specification, and 29 of 29 injected bugs caught by each of two suites: `docs/AUDIT.md`.)
3. **Money committed before the outcome, unearned money returned.** The whole grant is deposited at creation (checked to arrive exactly) and the unearned part is refundable to the funder after the end by anyone.
4. **Evidence a reviewer can recompute.** A public report with the policy hash recomputed in the browser, exact figures, each wallet's activation record with the two payments that satisfied the condition, exports in JSON and CSV, and a checker for a file somebody sent: `/program/<id>/report`, `/app/reports`.
5. **The price of cheating is shown, not hidden.** The exposure simulator computes the cheapest way anyone could force each tier (`2 × minimum × threshold`, paid to the merchants), compares it with what the tier pays, and the integrity page reports observations about the payments (repeat payers, same-source funding, concentration, timing) with their numerators, denominators and coverage, and no score and no verdict.
6. **QIE-native settlement and identity.** QUSDC settles every payment; QIE ID names are shown beside (never instead of) addresses; QIE Wallet is detected through EIP-6963 and `window.qie`; the QIE explorer's index supplies history. Nothing here claims QIE Wallet was tested natively, or that QIEDEX or QIE Safe is integrated (`docs/archive/HACKATHON_PHASE_05.md`).

## 5. Where the alternatives are better

* **Anything that is not a payment.** Research, code, community work, anything exploratory: a committee can judge it and Footfall cannot measure it. Footfall measures exactly one thing, and its report says what that does not establish.
* **Judgement.** A reviewer can notice what a rule cannot, such as a merchant that does not exist.
* **Breadth.** Request Network's documentation lists seven mainnets; Footfall is one contract on one chain with one token. Request also has features Footfall has not tried to build (cross-chain routing, batch payouts, compliance-gated payments).
* **Maturity and adoption.** Questbook reports 13M+ paid out and Arbitrum ran a 50-million-ARB programme through a DAO vote. Footfall has three rehearsal programmes on mainnet run with wallets its builder controls, and **no external user**.
* **Compliance.** Programmes that need KYC (Arbitrum's requires it) have a process; Footfall has none and does not claim to.
* **Reputation and narrative.** Karma GAP carries a grantee's history across programmes; Footfall records one programme's payments only.

## 6. How they could be used together (possible, not built)

A programme could pair Karma GAP for a grantee's narrative updates with Footfall for the payment-based tranche; an Allo-style pool could fund the programme that a Footfall contract then releases. Nothing in this repository implements either, and no such integration is claimed.

## 7. The QIE ecosystem

* **What QIE itself does with adoption-based payment.** The Hackathon 3.0 site pays winners "50% immediately on Dec 10, 2026" and the remainder "after meeting any 3 traction milestones within 90 days", with milestones such as "wallet growth, transaction volume, recurring users, merchants, active monthly usage, and revenue generation". Press coverage also describes a US$1,000,000 grant for a single project that shows measurable adoption. Both are the same instinct as Footfall (pay for observed usage); both are decided by people, for one recipient, and neither is a tool a funder can configure for a cohort of merchants.
* **Analytics.** QIE's explorer (`mainnet.qie.digital`) exposes the token-transfer and log index Footfall uses for history and for the funding-relationship lookup, QIE's name service resolves QIE IDs, and third-party aggregators such as DefiLlama list QIE's chain-level fees. **None of these funds an outcome.**
* **A search on 29 Nov 2026** for a QIE-native programme or product that funds merchant activation found none: only the grant and hackathon above, and promotional coverage. That is the result of the searches made, not a claim that none exists.

## 8. Limits of this comparison, and sources

Read on 29 Nov 2026. Pages change; vendor figures (Questbook's totals, Request's volumes) are the vendors' own and are not verified here. No product was used. Statements marked "not described in the pages read" are not statements that the capability is absent.

* Gitcoin, Milestone-Based Funding: https://gitcoin.co/mechanisms/milestone-based-funding
* Gitcoin, Retroactive Funding: https://gitcoin.co/mechanisms/retroactive-funding
* Gitcoin, Allo Protocol (status paragraph): https://gitcoin.co/apps/allo-protocol
* Gitcoin, Grants Stack: https://gitcoin.co/apps/gitcoin-grants-stack
* Karma GAP documentation: https://docs.gap.karmahq.xyz/ and https://docs.gap.karmahq.xyz/overview/how-does-it-work
* Questbook: https://www.questbook.app/
* Request Network documentation: https://docs.request.network/ and its supported-chains page
* Arbitrum, How to Apply: Short Term Incentives Program: https://forum.arbitrum.foundation/t/how-to-apply-arbitrum-short-term-incentives-program/16545
* QIE Hackathon 3.0 (payout and judging rules): https://hackathon.qie.digital/
* QIE press coverage of the US$1,000,000 grant: https://www.cryptopolitan.com/1000000-for-one-idea-qies-global-grant-for-the-first-truly-scalable-web3-application/
* DefiLlama chain fees for QIE: https://defillama.com/fees/chain/qie
