# Phase 03: programme management, funder experience and merchant commerce

> **Historical record (phase 03).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 28 Nov 2026. The interface is the Sequencer; this phase makes it a complete product for each participant. Contract unchanged.

## 1. Routes

| Route | Shell | What it is |
| --- | --- | --- |
| `/` | marketing | landing |
| `/app` | app | wallet-aware overview: programmes funded, programmes where the wallet is builder or merchant, outstanding actions, escrow solvency |
| `/app/programmes` | app | "my programmes" with the wallet's roles |
| `/app/merchant` | app | the merchant workspaces for programmes where the wallet is enrolled |
| `/programmes` | app | public explorer: search by id or address, filter by status |
| `/create` | app | the six-stage creation wizard (section 3) |
| `/program/[id]` | app | the programme dashboard, seven tabs (section 4) |
| `/program/[id]/integrity` | app | the integrity analysis (Phase 04) |
| `/program/[id]/merchant` | app | the merchant workspace, also the target of invitation links (section 5) |
| `/pay/[programId]/[invoiceId]` | checkout | customer checkout (section 6) |
| `/simulator` | app | the exposure simulator (Phase 04) |
| `/integrate`, `/security` | app | developer guide, trust assumptions |

No public URL changed. Every navigation item leads to a working page; nothing is listed that does not exist.

## 2. Discovery and the funder workspace

The contract's `ProgramCreated` event indexes only the programme id, not the funder, the builder or the merchants, so a complete portfolio for a wallet cannot be indexed without a backend. What is built instead is a **bounded explorer with an explicit coverage statement** (`web/lib/discovery.ts`):

* programmes are walked newest to oldest in pages of 20, with a hard cap of 200 and six reads at a time; summaries of settled programmes are cached for good, live ones for 30 s; rosters are read only when a wallet is connected (a merchant role needs them);
* the list always says what it covered: "Complete: all N programmes read" or "Partial view: the newest M of N", and a failed read is counted and shown, never hidden;
* a partial scan is never presented as the wallet's whole portfolio.

Per programme: id, status, funder, builder, cohort size, activated wallets, committed funding, earned, locked, claimed and refunded funding, duration, and the actions the connected wallet may take (claim, refund). Escrow solvency (`web/lib/solvency.ts`) reads `totalOpenLiabilities`, the QUSDC balance of the contract and the block at **one pinned block number**, so the two numbers describe the same moment; a deficit is shown as one, and there is no emergency control to offer.

## 3. The creation wizard

Six stages, each reachable only once the earlier ones are complete (finished stages can be reopened), with the agreement so far, its one-sentence policy and the deposit beside every stage.

1. **Programme details**: what the programme does, the funder (the connected wallet) and the builder (an address or a QIE ID), and two presets: the **commercial pilot** and a **rehearsal** (labelled "not a pilot").
2. **Merchant cohort**: one wallet, a pasted list, or a CSV file (read in the browser as plain text, one column, 200 KB cap; a cell such as `=HYPERLINK(...)` is simply an invalid wallet). Every line gets its own verdict: valid, invalid format, bad checksum, zero address, funder or builder, duplicate of line N, a QIE ID with no record, a lookup that could not be made. Lines can be corrected and removed; the roster size is held to the contract's 3 to 50. QIE IDs are resolved in both directions with the lookup time, and a mismatch (the address's default name is another name, or it has none) is shown, not hidden. The stage says the roster is immutable and that listing an address does not establish consent or ownership.
3. **Activation conditions**: minimum invoice, repeat interval, start and expiry, validated against the **chain's** clock and the contract's rules (a start in the past is allowed, as in the contract; an end less than five minutes ahead is refused as an app-side margin; an interval equal to or longer than the window is the contract's `InvalidGap`). A drawn example of two payments separated by the configured interval.
4. **Reward milestones**: both tiers, total committed funding, and the exact exposure (Phase 04).
5. **Integrity and financial review**: the complete terms, the roster with QIE evidence on request, the exposure and a hypothetical reimbursement table, the timing, a readiness checklist (wallet, network, QUSDC balance, allowance, gas for the two transactions as an upper bound, escrow solvency), what the funder is relying on (no admin or upgrade path; QUSDC has a role that can burn tokens from any address; the contract sees payments, not people; wallets change hands) and acknowledgements that must be ticked. They belong to the exact terms: changing a term clears them.
6. **Review and fund**: approve **exactly the deposit**, then create. The confirmed programme shows its number from the `ProgramCreated` event, the funding **read back from the contract**, the policy hash **recomputed in the browser** and compared with the stored one, both transaction links, the shareable URL, and one onboarding link per merchant.

**Transaction accuracy.** Nothing is repeated automatically. A wallet refusal, a simulated revert and a transaction that was mined and failed are each reported as what they are ("Nothing was sent", "failed on-chain"). If a transaction was **broadcast and the page then lost track of it**, the state is *sent, not confirmed*: the control is disabled with an explorer link, "Check again" looks the receipt up (and, for a creation, recovers the programme number from the receipt), and only after the person says they checked can it be sent again. If the approval succeeded and the creation did not, the page says the permission is still in place, for exactly the deposit and only for the Footfall contract, and offers a real "withdraw the approval" (an `approve(spender, 0)`).

## 4. The programme dashboard

Above the tabs, always: status, activated wallets and the activation rate, the total grant, earned-unclaimed, claimed, locked and refunded funding, the time remaining or the completion date, and **the next action** in words (derived from contract state and the connected wallet: "2 more wallets must activate to earn tier 2", "You can refund tier 2 (20 QUSDC)", "Settled").

Tabs (the active one is in the URL fragment): **Overview** (the activation ledger, kept as the signature view, the deposit strip, analytics), **Milestones** (both tiers with the valid action, requirements and state), **Merchant cohort** (per wallet: status, first and activating payment with transaction links, payments, when a repeat counts from; QIE IDs on request), **Activity** (events with links), **Integrity** (Phase 04), **Policy** (immutable terms, the policy hash **recomputed in the browser**, contract and token addresses, the creation transaction, the roster in supply order), **Reports** (a plain-text summary; the evidence centre arrives in Phase 06).

### Analytics (`web/lib/analytics.ts`)

Fifteen figures, each with what it counts and out of what, and where it comes from. **Contract state** is exact: activation count and rate, wallets awaiting a first payment, awaiting the repeat payment, eligible for it now, programme payments, qualifying activation payments, additional payments, duration, committed and claimed funding, committed and earned funding per activated wallet. **Event history** is exact only when every paid invoice is known (`known === Σ paidCount`); otherwise gross payment volume and distinct payers are shown as "at least" with a "lower bound" tag. Wallet activation is never called customer retention.

## 5. Merchant onboarding and workspace

A merchant opens an invitation (`/program/[id]/merchant?wallet=0x…`: the link names the wallet it was prepared for; it enrols no one, and connecting a different wallet is called out), connects, and sees a path from invitation to a second payment: enrolment verified against the roster, what the programme asks (minimum, interval, window, who cannot pay), their activation status and the ledger row, the first qualifying payment, when a repeat counts from, what has been received (exact, or "at least" when the list does not cover every paid invoice), and a payment request form with a validated amount, an optional reference (with a warning against personal data), the programme association, the confirmed invoice, a link, a QR code, copy and (where the browser supports it) share. Their invoices are listed as paid, awaiting payment or expired. Guidance exists for a wallet that is not enrolled, a programme that has not begun or has ended, a wallet with no gas, and the wrong network.

## 6. Customer checkout

Amount due, the merchant (QIE ID where it has one), the programme, network, token and expiry; an explicit statement of who can pay and, with a wallet, a specific reason if this one cannot. A step list (connect, network, balance and network fee, allowance, pay, receipt) with the current step marked; the **allowance is explained as permission, not payment**. Handled states: invalid link, invoice not found, already paid (the receipt), expired, programme not yet open, wrong network, insufficient QUSDC, no gas, ineligible payer (merchant, funder, builder or enrolled wallet, each named), a rejected signature, a pending transaction, a failed transaction, a transaction that may or may not have been mined, and an RPC that does not answer. The receipt shows the real transaction link and the amount the contract recorded (it accepts a payment only if the merchant's balance rose by exactly that amount).

## 7. Verification

| What | Result |
| --- | --- |
| `test/Lifecycle.test.ts` | **11 passing**: a funder creates and funds through the helper; a reviewer with no wallet reads the programme through the app's own data layer after every step; refusals in the app's words (not enrolled, below the minimum, a merchant, another enrolled wallet, the funder or the builder paying); first payment; an early repeat that does not count; the interval passing (eligible) and activation; tier 1 earned and claimable; the end; a claim to the builder and a refund to the funder sent by an unrelated account that gains nothing; the settled state with an empty, solvent escrow; a settled tier cannot be settled twice; no invoice after the end |
| `test/Wizard.test.ts` | 26 passing, including the differential check against the contract |
| `test/Cohort.test.ts`, `test/Analytics.test.ts`, `test/Policy.test.ts`, `test/QieId.test.ts` | 25, 21, 6 and 47 passing |
| Browser suite (`scripts/e2e-ui.js`, real Chromium, seeded local chain) | see section 8 |

## 8. Browser results

The combined run for Phases 02 to 04 is in `docs/archive/HACKATHON_PHASE_02.md` section 6: **249 of 249** browser checks and **258 of 258** responsive checks. The Phase 03 flows it covers are the wizard (W1 to W5, including a wallet that refuses, a creation that is sent and then loses track of, and the wrong network), the dashboard tabs and analytics (P1), merchant onboarding, checkout in every handled state, and the scale checks (a programme with 228 invoices costs 46 RPC calls to open against 27 for a quiet one, and reads only each wallet's first and activating invoice).
