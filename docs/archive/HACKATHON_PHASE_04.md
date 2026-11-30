# Phase 04: adoption integrity engine and economic exposure analysis

> **Historical record (phase 04).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 28 Nov 2026. This phase adds a transparency layer around the existing contract. It changes no contract behaviour, adds no dependency and uses no model for anything that can be computed.

## 1. The weakness this phase addresses, stated plainly

Footfall proves that enrolled wallets were paid, in QUSDC, twice, a set time apart, by wallets that are not the merchant, the funder, the builder or another enrolled wallet. It does **not** prove unique people, unique businesses, genuine sales, independent counterparties, organic demand, the absence of collusion, the absence of reimbursement, or independent control of wallets. The payer exclusions are meaningful and insufficient.

So the product does not claim more than it knows. Everything below measures and shows; none of it scores, ranks, labels or blocks.

## 2. Corrected economic exposure (`web/lib/economics.ts`)

The previous check compared each tier's reward with the gross volume for its own threshold. Rewards accumulate, so that hid two numbers. With `m` the minimum invoice, `T1`, `T2` the thresholds and `R1`, `R2` the rewards, all in exact `bigint` token units:

| Quantity | Formula | Meaning |
| --- | --- | --- |
| Tier 1 gross volume | `G1 = 2·m·T1` | each activated wallet needs two paid invoices of at least `m` |
| Tier 2 cumulative gross volume | `G2 = 2·m·T2` | |
| Additional volume, tier 1 to 2 | `Ginc = 2·m·(T2 − T1)` | |
| Tier 1 ratio | `R1 / G1` | reward released per unit of qualifying volume |
| Cumulative tier 2 ratio | `(R1 + R2) / G2` | reaching tier 2 releases both |
| Marginal tier 2 ratio | `R2 / Ginc` | what the step from tier 1 to 2 adds |

Ratios are kept as exact fractions of integers and rounded half-up only for display. Zero, negative and non-integer inputs return no ratio and a list of problems instead of throwing.

**The worked example, from the original default programme** (minimum 0.5, tier 1 at 2 wallets for 5, tier 2 at 4 wallets for 20 QUSDC): `G1 = 2`, `G2 = 4`, `Ginc = 2` QUSDC; total funding 25; tier 1 ratio 2.5; cumulative ratio **6.25**; marginal ratio **10**. These are asserted in `test/Economics.test.ts`, in the integrity engine's output (`test/Integrity.test.ts`) and in the browser (the wizard's stage 4 shows 2.5 ×, 6.25 ×, 10 ×).

### What these numbers are not

The gross volume is **not** the cost of manipulating a programme. Merchants and payers may be the same people, payments can be reimbursed or sent round in a circle, the same capital can be reused, and gas and operating costs differ. A ratio under 1 is not a guarantee of safety; a ratio over 1 is not evidence of anything. The interface says this next to every figure, never calls a programme secure or manipulation-proof, and never uses the words "safe" or "fraud" in an exposure message (asserted in tests).

### Hypothetical reimbursement sensitivity

`sensitivity(terms, steps)` recomputes the ratios as if a share of the gross volume (0, 25, 50, 75, 90%) were reimbursed outside the chain, so the volume genuinely at stake is `(1 − share) × G`. Every row is labelled "hypothetical". The interface states that Footfall has detected no reimbursement unless a transaction is cited.

### Presets

The old default (the original example above) opened the funder's review with a reward 2.5 times the volume behind it. The wizard's presets are now written so neither opens with a warning: the **commercial pilot** (14 days, 24 h interval, minimum 5, 3 wallets for 10, 6 for 20: ratios 0.33, 0.5, 0.67) and the **rehearsal** (30 minutes, 2 minutes, minimum 0.1: 0.5, 0.67, 1.0). Any terms that do carry a warning require an explicit acknowledgement before funding (stage 5).

### The simulator (`/simulator`)

A public page, no wallet: minimum, both thresholds and rewards, cohort size, three starting scenarios (the original default, the pilot, the rehearsal). Total funding, gross volumes, cumulative and marginal exposure, ratios and observations update as the inputs change; invalid input gets named reasons; the reimbursement assumptions are selectable and labelled hypothetical; the scenario is carried in the address bar so it can be linked to, and nothing is stored.

## 3. The integrity engine (`web/lib/integrity.ts`)

A pure function, `analyseIntegrity(view, config?)`, of contract state and the programme's events. The same programme gives the same report in any event order (tested). Output:

* **Snapshot and coverage**: programme id, block number and chain time of the snapshot, event source (explorer / RPC / contract state only), payments known against payments the contract counted, whether history is complete.
* **Qualifying payments**: every wallet's first and activating payment, taken from **contract state**. They are exact whatever the history says, and carry transaction links when events are available.
* **Payer concentration**: distinct payers; per payer the number of qualifying payments, their share of payments and of volume (exact fractions), the merchants it paid; the largest payer; payers that paid at least two different merchants, with those merchants; the Herfindahl–Hirschman index by payments and by volume on the usual 0 to 10,000 scale, `HHI = 10,000 · Σ cᵢ² / C²`, as an exact fraction. A shared payer is described, never accused: a customer can legitimately buy from several shops.
* **Repeat-payment records** for each activated wallet: both invoices, both times, the actual interval against the required one (and the slack), both payers, whether the same address paid both. The output states that a repeat from the same address is not an independent customer coming back, which this evidence cannot establish.
* **Minimum-payment concentration**: payments exactly at the minimum (count and share), four amount bands (exactly the minimum, up to 2×, up to 10×, above), the median (middle two averaged, rounded down to the smallest unit), smallest and largest. Not classified as malicious: it can be a rational response to the programme's own incentive.
* **Timing**, with every threshold written into the report and configurable: repeats within `immediateSeconds` of eligibility (10% of the interval, clamped to 300 to 3,600 s); activation clusters (each within 3,600 s of the last, from 2); qualifying payments in the last 10% of the window; additional payments made before eligibility. All boundaries are inclusive and tested at the exact second.
* **Economic exposure** as above, **identity evidence** (QIE IDs, looked up on request), the **limitations** that apply to this particular report, and the supporting transaction references.

There is no composite number, no "risk", no "suspicious", no rating and no verdict anywhere in the output (a test searches the serialised report for those words).

### What it can and cannot do

It is an analytical layer. The contract is immutable, so unless a new reviewed contract enforces an integrity condition this analysis **cannot hold, reverse or reduce an earned reward**. There is deliberately no "hold payout" control, and the interface says so. It informs the design of the next programme and the inspection of the evidence behind this one.

## 4. Observable funding relationships (`web/lib/funding.ts`)

**Investigated.** The explorer's account API (`module=account&action=tokentx&contractaddress=<QUSDC>&address=<payer>&sort=asc&page=1&offset=50`) returns QUSDC transfers for an address with sender, recipient, value, hash and timestamp (checked live against `mainnet.qie.digital` on 28 Nov 2026; it works and pages). So a bounded, one-hop lookup is reliable enough to offer, on request.

**Bounds**: at most 20 payers, three requests at a time, 50 transfers per payer, oldest first, 10 s timeout, one hop. No multi-hop tracing, no clustering, no inference about identity. A payer whose earlier history is longer than the limit is marked truncated.

**What it reports**: (a) the funder, the builder or an enrolled merchant sent QUSDC to a payer before that payer's first qualifying payment in the programme, with the transaction; (b) several payers received QUSDC from the same source before their first qualifying payments, with the transactions. Every result carries the notes that a transfer is not proof of common ownership and that a shared source can be a faucet, an exchange or a shared friend. When the index does not answer the result says "could not be checked" (and that this says nothing about the payers); when no index is configured it makes no request.

## 5. The interface

* `/program/[id]/integrity`, and the dashboard's Integrity tab, render the same view in the order the evidence reads: evidence coverage (with the thresholds used), payer distribution, merchant activation evidence, payment amounts, timing, funding exposure, funding relationships (button), identity evidence (button), what this shows and does not, limitations.
* Looking up funding relationships and QIE IDs are explicit actions, each stating what is sent where.
* Every observation links to the transactions behind it.

## 6. Tests

| Suite | Tests | What it pins |
| --- | --- | --- |
| `test/Economics.test.ts` | 14 | the three ratios and gross volumes exactly, the original example (2, 4, 2, 25, 6.25, 10), huge amounts, rounding, zero and invalid input, determinism, the reimbursement table, no "safe" or "fraud" in a message |
| `test/Integrity.test.ts` | 27 | one payer across every merchant (index 10,000), equal payers (2,500, exact fraction), shared payers, same and different repeat payers, volume against count shares, the amount bands and the median (odd and even), 10³⁰-unit amounts, the timing thresholds and clusters and near-end boundaries to the second, partial history, missing transaction evidence, duplicate events, indexer outage, no score or verdict words, reproducibility under reordering |
| `test/Funding.test.ts` | 13 | the exact explorer query, participant-funded and shared-source relations, only funding before the first payment, mints ignored, the boundary second, malformed rows dropped, an explorer that is down, partial answers, truncation, the 20-payer and three-at-a-time bounds, no index configured, the qualification text |
| `test/Wizard.test.ts` (differential) | 1 of 26 | 400 generated programmes judged identically by the wizard's validator and by the real contract (78 accepted, 322 refused, 0 disagreements) |

Run with `npx hardhat test test/Economics.test.ts test/Integrity.test.ts test/Funding.test.ts test/Wizard.test.ts`.

## 7. Limitations (kept deliberately)

* Event history is the only source for the amount and payer of payments that were neither a wallet's first nor its activating payment; with incomplete history those observations are lower bounds and say so.
* Identity evidence is only as good as the QIE ID registry: most honest wallets have no name.
* The funding lookup sees QUSDC only, one hop only, and only through the explorer's index.
* The thresholds are defaults chosen to be readable, not calibrated against data; they are printed so a reader can disagree with them.
