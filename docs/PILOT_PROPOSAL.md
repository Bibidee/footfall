# Proposed pilot: payment-based merchant activation

> **Status of this draft (28 Nov 2026):** written alongside Phase 06. The public evidence report (`/program/<id>/report`), the evidence-file checker (`/app/reports`) and the rewritten developer page that it refers to are added by the Phase 06 commits that follow; until then those paths do not exist in the application. Remove this note when they land.

> **This is a proposal.** It has not been requested, reviewed, approved, endorsed or funded by QIE, QIE Wallet, QIE ID, QIEDEX or any other organisation, and as of 28 Nov 2026 nobody has agreed to run it. It is written so that an ecosystem growth team, QIE's or another's, could read it in a few minutes, change the numbers, and say yes or no. The three programmes already on QIE mainnet are rehearsals run with wallets the builder controls and are not evidence of adoption (`docs/MAINNET_E2E.md`).

## 1. What the pilot tests

One question: **will a funder move a real activation grant onto a fixed on-chain rule, and does the rule produce evidence the funder trusts?**

It does not test whether merchants like Footfall, whether the market is large, or whether the rule measures real sales. Those are separate questions and the contract cannot answer them (`docs/KNOWN_LIMITS.md`).

## 2. Proposed parameters

The starting point is the application's own "Commercial pilot" preset, so that the guided creation flow can fill it in. The funder changes anything. All values are chosen by the funder at creation and cannot be changed afterwards.

| Parameter | Proposed value | Why |
|---|---|---|
| Settlement | QUSDC on QIE mainnet (chain 1990) | The only token the deployed contract is verified with here |
| Funder | The organisation's treasury wallet (an ordinary wallet, or a contract wallet; both work with the contract) | Fixed at creation; also the only party a refund can go to |
| Builder (beneficiary) | The integrator or merchant-acquisition partner that recruits the merchants | Fixed at creation; receives earned tiers, nobody else can |
| Merchant cohort | 6 to 10 merchant wallets approved by the funder (the contract accepts 3 to 50) | Large enough for two tiers, small enough to review by hand |
| Window | 14 days | Long enough for a repeat payment a day or more after the first, short enough to review |
| Repeat interval | 24 hours | A merchant counts only if a second, separate invoice is paid at least a day after the first |
| Minimum payment | 5 QUSDC | See section 3 |
| Tier 1 | 3 activated wallets release 10 QUSDC | |
| Tier 2 | 6 activated wallets release a further 20 QUSDC | |
| **Total committed** | **30 QUSDC** | See below |

**Why so small.** The contract is self-reviewed with tools and is **not independently audited**, and the settlement token has a role that can burn from any address (`docs/KNOWN_LIMITS.md`). A first pilot should hold only what the funder would accept losing to either risk. If the pilot goes well, the next step is an independent review, then a larger programme; scaling the rewards is a choice for the funder, not a change to the contract.

## 3. What the minimum payment does

The cheapest way for a builder to force a tier is to pay its own merchants twice each. Forcing tier *k* costs at least `2 × minimum × threshold`. With these parameters:

| Tier | Wallets | Cheapest forcing cost | Tier pays | Pays ÷ cost |
|---|---|---|---|---|
| 1 | 3 | 2 × 5 × 3 = 30 QUSDC | 10 QUSDC | 0.33 |
| 1 and 2 | 6 | 2 × 5 × 6 = 60 QUSDC | 30 QUSDC | 0.50 |

A ratio below 1 means a builder paying independent merchants itself would lose money. **This holds only if the merchants are independent of the builder.** If the merchants are the builder's own wallets, the payments come back and the real cost is gas. The deterrent is real and is not a guarantee, and the exposure simulator in the application shows the same arithmetic for any parameters before the funder commits.

## 4. Evidence collected

All of it is derived from the chain. None of it needs the Footfall maintainers.

| Evidence | Where |
|---|---|
| Programme terms, policy hash, funder, builder, roster, window, tiers | The programme's evidence view; the hash can be recomputed from chain, contract, programme number, terms and ordered roster |
| Each activated merchant: first payment, activating payment, payers, amounts, times, interval | The evidence view and the exported files |
| Money: committed, earned, claimed, locked, refunded, and the contract's balance against its open liabilities | The evidence view and the solvency card |
| Integrity observations: repeat payers, same-source funding, concentration, timing | The integrity page, labelled as observations with their coverage |
| Exports | JSON (exact decimal strings), CSV (spreadsheet-formula-safe), and a printable report |
| Optional merchant consent | Signed off-chain messages the funder collects before enrolling a wallet |
| Qualitative | Short interviews with the funder, the builder and two or three merchants, recorded with their consent |

## 5. Responsibilities

| Party | Does | Does not |
|---|---|---|
| **Funder** | Chooses and reviews the parameters, funds the programme, can refund unearned tiers after the end | Cannot change terms, roster or builder after creation |
| **Builder** | Recruits the merchants, helps them issue payment links, receives earned tiers | Cannot be changed; cannot touch unearned funds |
| **Merchants** | Create invoices and receive real payments, directly, in QUSDC | Are not custodied; nobody holds their keys |
| **Customers** | Pay the invoices | Need QUSDC and a little QIE for gas |
| **Footfall** | Provides the contract, the application and a supported onboarding | Takes no fee, holds no funds, has no admin key, and attests to nothing |

## 6. Operational workflow

1. **Agree** the parameters and the success criteria in section 7. Write them down before anything is signed.
2. **Prepare** the funder's wallet with 30 QUSDC and a little QIE. QUSDC can be obtained through QIE's own tools; the application links to them and integrates none.
3. **Collect** the merchant wallets and, optionally, a signed consent from each.
4. **Create and fund** the programme through the guided flow. The application reads the programme back from the chain and checks the policy hash against the terms the funder entered.
5. **Onboard** each merchant: the merchant console creates an invoice and a payment link. Nothing is installed.
6. **Run** the window. The funder and builder watch the dashboard; the integrity page and the solvency card are read-only.
7. **Claim** earned tiers (anyone can trigger the claim; the money goes only to the builder) and **refund** any unearned tier to the funder after the end.
8. **Report**: export the evidence, review it with the funder, and write up what happened, including anything that looked wrong.

## 7. Success criteria, written in advance

The pilot is a **success** if all of these hold:

1. The programme was created and funded, and its recomputed policy hash matched the chain.
2. At least tier 1 was earned: 3 or more enrolled wallets activated.
3. For those wallets, the integrity page shows no observation the funder judges to undermine the result, or the funder has recorded why it does not. (The funding-relationship check is bounded and says what it did not cover.)
4. The funder, or someone they choose, reproduced the activation count from the exported evidence without help from the Footfall maintainers.
5. The contract's balance covered its open liabilities for the whole programme and every unearned tier was refunded to the funder.
6. The funder says, and it is recorded as given, whether they would run a second programme on the same rule.

The pilot is a **learning result, not a failure,** if it ends with fewer than 3 activated wallets, provided the reasons are recorded: which merchants never created an invoice, where payers dropped out, what the funder found confusing.

The pilot is **stopped early** if the contract's balance ever falls below its open liabilities, or if the funder asks to stop (the unearned money then returns to the funder at the end like any other).

What is deliberately not a criterion: the number of merchants, the number of payments, the amount of volume or any press. Those are easy to inflate and say little about whether the rule works.

## 8. Integrity limitations the funder should accept before starting

* The rule counts paid invoices. It does not prove a merchant is a separate business, that a sale happened, or that the payer is unrelated to the builder.
* A builder can arrange payments. The minimum payment makes this costly only if the merchants are independent of the builder.
* The funding-relationship check reads token transfers from the explorer's index with fixed limits on how many payers and how far back it looks. It reports what it covered and cannot see off-chain arrangements.
* Wallet ownership can change hands; the chain cannot tell.
* Merchant activity is public.
* The contract has no administrator, so a mistake in a programme is fixed by a new programme, not by an edit.
* The contract is not independently audited and the settlement token has an issuer role that can burn balances. Keep the deposit small.

## 9. Costs

| Item | Amount |
|---|---|
| Deposit | 30 QUSDC, returned to the funder to the extent it is not earned |
| Footfall fee | None. The contract takes no fee |
| Network fees | A few thousandths of a QIE per transaction (a full rehearsal run cost the funder roughly 0.0006 QIE for two transactions, `docs/MAINNET_E2E.md`) |
| Staff time | The funder's reviewer, and the builder's time with the merchants. Footfall's onboarding support is provided during the pilot |

## 10. Timeline

| Week | Work |
|---|---|
| 0 | Agree parameters and success criteria; choose the builder and the cohort |
| 1 | Fund the programme; onboard merchants; first invoices |
| 2 to 3 | The programme window; weekly check-in |
| 3 | Window ends; claim and refund |
| 4 | Export evidence; reviewer reproduces the count; interviews |
| 5 | Written result against section 7, shared with the funder first and published only with consent |

## 11. What would be asked of the organisation

* A decision-maker to agree the parameters and success criteria.
* A funder wallet with the deposit and a little QIE.
* A builder and 6 to 10 merchant wallets, or approval for the builder to recruit them.
* About three short interviews at the end.
* Permission, if wanted and only with consent, to publish the result.

Nothing is asked in the way of endorsement, branding, or a statement about QIE's plans.

## 12. If you want to run it

Open the guided flow at https://the-footfall.vercel.app/create, choose "Commercial pilot", and replace the builder and cohort. The exposure simulator at `/simulator` shows what the same parameters imply before anything is signed, and `docs/ONBOARDING.md` is the short version of this document for a developer, funder or merchant.
