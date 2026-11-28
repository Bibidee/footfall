# Commercial strategy

> **Status of this draft (28 Nov 2026):** written alongside Phase 06. The public evidence report (`/program/<id>/report`), the evidence-file checker (`/app/reports`) and the rewritten developer page that it refers to are added by the Phase 06 commits that follow; until then those paths do not exist in the application. Remove this note when they land.

Status: a working hypothesis, written on 28 Nov 2026. **No customer has been interviewed, no pilot has been agreed, no revenue exists and no price has been tested.** Every number below is either arithmetic from a stated assumption or a question to be answered by a customer. Nothing here is a forecast.

## 1. What is being sold

Footfall is one narrow product: **a grant that pays for payment-based merchant activation, and that is released by the contract itself.**

A funder fixes a roster of merchant wallets and a payment policy before anything happens. A builder (the party that brings the merchants) is paid only when the contract has recorded enough of those merchants taking two qualifying payments a set time apart. Unearned money returns to the funder. There is no owner, administrator, oracle or upgrade path between the evidence and the payout.

What is implemented and verified today: that one programme type, on QIE mainnet, with the web application around it (guided programme creation, a funder workspace, a programme dashboard, a merchant console, a checkout, an exposure simulator, an integrity page and a public evidence view). What is **not** implemented, and is therefore not sold: other activation rules, other chains, a fee, fiat, identity checks, compliance tooling, a hosted multi-tenant service.

## 2. The first customer

**The organisation that administers adoption-oriented financial incentives on a payments-oriented chain or network.** Concretely, the growth, ecosystem or grants team of:

| Candidate | What they do today that Footfall would replace or support |
|---|---|
| A blockchain foundation or ecosystem fund | Pays builders for "merchants onboarded" on a milestone report |
| A payment network or stablecoin payment company | Pays integrators and resellers for merchants that go live |
| An accelerator or grants programme | Pays cohort companies against adoption milestones |
| A merchant acquisition programme | Pays acquirers or agents per activated merchant |

The user inside the customer is the person who has to answer "what did we get for this money?" to a board or a community. That is the person the evidence view, the exports and the integrity page are for.

The first target is the one the product was built around: **the QIE ecosystem**, because the settlement token (QUSDC), the wallet (QIE Wallet), the naming service (QIE ID) and the explorer already exist there and the contract is already deployed and source-verified there. This is a place to start, not a claim that anyone at QIE has asked for it; see `docs/PILOT_PROPOSAL.md`, which is a proposal and nothing more.

## 3. The customer's problem

Activation grants are usually paid on a report: "we onboarded 40 merchants". The funder then has three bad options.

1. **Trust the report.** Cheap, and exposed to inflation and to merchants that signed up and never transacted.
2. **Verify by hand.** A person reads wallets and invoices on an explorer, per merchant, per programme. Slow, inconsistent, and not repeatable by a third party.
3. **Pay late.** Hold the money until the review finishes. The builder carries the cash-flow risk and the funder carries the dispute.

Footfall replaces the argument with a rule written down before the money moves: *an enrolled wallet counts once it has taken two paid invoices at or above the minimum, the second at least the interval after the first.* The rule is public, the money is locked in the contract from the first block, and anyone can recompute the result from the chain.

What the rule does **not** establish is written in `docs/KNOWN_LIMITS.md` and repeated in the product: it does not prove a merchant is a unique business, that a payment was a real sale, or that the payer was independent of the builder. The product's answer to that is not to hide it. The exposure simulator prices the cheapest way to force each tier, and the integrity page lists observations (repeat payers, same-source funding, concentration, timing) as observations, with no score and no verdict. A funder who sees them can set the minimum payment high enough that forcing a tier costs more than the tier pays.

## 4. What the customer does today, and where Footfall differs

These are descriptions of common practice, not a market study and not named competitors. Verified, named comparisons are kept in `docs/DIFFERENTIATION.md`.

| Alternative | How it works | Where it is weaker for this job | Where it is stronger |
|---|---|---|---|
| Milestone grant from a treasury wallet or multisig | A committee reviews a report and releases funds | Release depends on judgement and delay; the funder can change the terms; the builder carries cash-flow risk | Flexible, handles any outcome, no new tooling |
| Spreadsheet and manual explorer checks | Staff read wallets and invoices | Not repeatable by a third party; hard to scale past a handful of merchants | No integration needed |
| Referral or affiliate tracking by a payment processor | The processor's own database counts referrals | The count lives in a private system and the customer must trust it | Mature, covers fiat and off-chain activity |
| A generic milestone-escrow contract | Funds locked, an arbiter or oracle releases them | The release is still a person or a feed, not the payment event itself | General purpose |
| Retroactive or public-goods style rewards | Pay after the fact for impact judged by a community | No advance commitment; the builder cannot plan | Rewards unplanned value |

Footfall's differentiated approach is the combination of four properties that this contract has and that can be checked rather than asserted:

1. **The money is committed before the activity.** Escrow is funded at creation; `totalOpenLiabilities` is a public number.
2. **The terms cannot move.** Funder, beneficiary, roster and rule are fixed and bound by a policy hash that anyone can recompute (`docs/POLICY_ENCODING.md`). There is no owner and no upgrade.
3. **The release is the evidence.** The same payment that the merchant receives is the event that counts. Nobody attests.
4. **The unearned part comes back.** After the end, tiers that were not met are refunded to the funder.

What it gives up in exchange: flexibility (one rule), reach (one chain, one token), and the ability to correct a mistake (no admin, so a wrong programme is fixed by a new one).

## 5. Barriers to adoption

| Barrier | Why it matters | What reduces it |
|---|---|---|
| Funders like discretion | A fixed rule means they cannot change their mind | Start with a small programme; the unearned part is refunded |
| Merchants must route payments through the contract | A checkout change, however small | Payment links need no integration (a hosted checkout page); the TypeScript helper is available for those who do integrate |
| Payments can be arranged | A builder can pay its own merchants | The economic check and integrity observations; a minimum payment that makes forcing a tier cost more than the tier pays |
| Settlement token risk | The QUSDC contract has a role that can burn from any address (`docs/KNOWN_LIMITS.md`) | Disclose it, keep deposits small, re-verify before each programme |
| No independent audit | A customer's security team will ask for one | Said plainly everywhere; the self-review evidence is public (`docs/AUDIT.md`); an independent review is the gate for larger deposits |
| One chain, one token | Limits the customer set | The contract is small and standard; a new deployment is possible but is a new instance with its own review |
| Legal, tax and compliance treatment of grants | Varies by customer and jurisdiction | Out of scope for the contract; the evidence exports are meant to feed whatever process the customer already has |
| Merchant consent | A wallet named in a roster has not agreed to anything | Optional signed consent (off-chain, EIP-712) so the funder can show who agreed to be enrolled |

## 6. How the first customers would be found

No outreach has been done. The plan is deliberately small.

1. **Make the proof inspectable.** A public, read-only evidence view for each programme and a pilot proposal a growth team can read in five minutes (`docs/PILOT_PROPOSAL.md`). The mainnet rehearsals (programmes #1 to #3, all labelled as rehearsals with wallets the builder controls) show the mechanics end to end; they are not adoption.
2. **Offer one small, fully supported pilot** to the QIE ecosystem team, framed as a trial of a rule, not a purchase. Fixed small deposit, short window, builder-supported onboarding, and an evidence report at the end.
3. **Use the pilot's evidence, whatever it says,** as the single reference. Success and failure are defined up front in the pilot proposal so that a weak result is a finding, not a disappointment hidden afterwards.
4. **Then repeat with two or three other ecosystems** that have a stablecoin and a merchant-payment story, which needs a redeployment on each chain (a new instance, a new review).

The honest position until step 2 produces data: Footfall has a verified mechanism and a usable interface, and no customer.

## 7. Revenue hypotheses

None of these exists in the product, and **the contract takes no fee**. Adding one would change what the audit evidence covers, so a fee is not added to demonstrate a business model. Prices are not proposed here because there is nothing to anchor them to; each row is a question.

| Model | What would be charged for | The hypothesis to test | How to test it cheaply |
|---|---|---|---|
| Managed programme subscription | Running programmes for a customer: setup, merchant onboarding, monitoring, a final report | A growth team values a managed, evidence-backed programme more than the staff time it saves | Run the first pilot as a managed service, record the hours spent, then ask what the customer would have paid |
| Enterprise evidence and reporting | Branded reports, retained exports, signed evidence packs for boards and auditors | The report is the artefact the customer actually needs | Ask the pilot customer to use the exported report in a real review and say what was missing |
| Advanced analytics | Cohort comparison across programmes, retention after the window, anomaly alerts | Funders want to compare programmes, not just read one | Needs more than one programme; not testable yet |
| Custom integrations | Checkout and point-of-sale integrations for a network's merchants | Integrators will pay to avoid building the checkout step | Count integration questions from the first builders |
| Managed operations | Funding, monitoring and settlement run on the customer's behalf | Some customers will not hold a wallet or run a dashboard | Offer it explicitly in the pilot and see whether it is taken |
| Optional disbursement-related fee (a later contract version) | A small share of released grants | Customers accept a published, immutable fee on a new instance | Cannot be tested without a new contract; deliberately deferred |

A worked example only to show how the arithmetic would run, on an invented assumption: if a managed service charged 3% of the funds a customer committed, a programme committing 10,000 QUSDC would produce 300 QUSDC. Whether any customer would pay 3%, or anything, is untested, and 10,000 QUSDC is far above what the unaudited contract should hold today.

## 8. Expansion, in the order it would be earned

| Step | What it needs | Status |
|---|---|---|
| More programmes for the same customer | Nothing new | Possible now |
| Independent security review | Funding and a reviewer | Not done; the gate for larger deposits |
| More activation rules (distinct payers, volume, recurring payments) | A new contract version, a new audit, new evidence | Not implemented; not claimed |
| Other chains and stablecoins | A redeployment per chain and a token review per token | Not implemented |
| Roster consent and richer identity (QIE ID, signed consent) | Already partly built as off-chain, optional evidence | Phase 05 of this build |
| Treasury integrations (multisig funders, Safe) | Verified on the target chain | Smart-contract wallets work with the contract (tested); the canonical Safe contracts are not deployed on QIE mainnet, so no Safe compatibility is claimed |
| DEX and liquidity links | A documented router or quote interface | Links only; no integration is claimed |

## 9. What is not claimed

* No traction, users, customers, partners, revenue or endorsements. Programmes #1 to #3 on mainnet are rehearsals run with wallets the builder controls.
* No claim that QIE, QIE Wallet, QIE ID, QIEDEX or any other party has reviewed, approved, funded or endorsed Footfall.
* No claim that the rule measures real sales, unique businesses or independent counterparties.
* No claim that pricing, willingness to pay or market size has been established.
* No claim of an independent audit.

## 10. The open question that decides the business

Would an ecosystem team, given a fixed rule and a public evidence view, actually move a real grant onto it, and keep doing so after the first programme? Nothing in this repository can answer that. The pilot is the experiment, and `docs/PILOT_PROPOSAL.md` defines in advance what would count as a yes and what would count as a no.
