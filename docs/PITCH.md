# Commercial pitch: Footfall for an ecosystem growth manager

**For:** the person who decides how an ecosystem's merchant-adoption budget is spent and has to explain the result. **Length:** about five minutes. **Nothing here is a forecast.** There are no market sizes, projections, investment interest or customers in this pitch because none exist; assumptions are labelled as assumptions.

## The problem you already have

You pay integrators, agencies or builders to bring merchants onto your network. The grant is released on a report: "we onboarded forty merchants". You can trust the report, check it by hand (a person reading wallets on an explorer, merchant by merchant), or hold the money until the review is done and take the dispute. Each costs you time or trust, and none gives a third party a way to check your decision.

## What Footfall does

You fix, before any activity, a cohort of merchant wallets and one rule: **a wallet counts once two invoices it created have been paid through the Footfall contract, each at least a minimum amount, the second at least a set time after the first.** You deposit the whole grant into the contract. The builder is paid only when enough of those wallets have counted; the part that is not earned goes back to you after the end. Nobody, including you and us, can change the terms afterwards, and the contract takes no fee.

**What you see.** A guided flow that fills a safe preset; a simulator that shows, in plain arithmetic, the cheapest way anyone could force each tier and what it would pay; a dashboard of the programme as it runs; and a public evidence report per programme with the policy hash recomputed in the browser, each merchant's two qualifying payments, exports and a print route.

## Why this beats manual milestone administration, and where it does not

| Manual milestones | Footfall |
|---|---|
| A reviewer reads evidence and approves | The contract records the payment that counts; there is no approval step |
| Terms can be renegotiated | Terms are fixed and bound to a hash anyone can recompute |
| Money sits with the funder until approved | Money is in the contract from the first block |
| The evidence is a report | The evidence is the chain, with a report that recomputes from it |
| Handles any deliverable | **Handles one outcome: payment-based merchant activation** |
| A reviewer notices a fake merchant | **The rule cannot tell a real sale from a staged one** |

## What the evidence does not show

This is the part to take seriously. The rule shows that enrolled wallets were paid, twice, a set time apart. It does not show that a merchant is a separate business, that a payment was a real sale, or that the payer was independent of the builder. A builder can pay its own merchants; the minimum payment can make that cost more than the tier pays, **but only if the merchants are independent of the builder**. Footfall prices that risk before you commit (the simulator) and reports observations about the payments afterwards (the integrity page), with no score and no verdict. It does not remove the risk.

Two further limits: the contract is **self-reviewed, not independently audited**, and the settlement token's administrator is a single externally owned account that can give any address the power to burn tokens, escrow included (`docs/KNOWN_LIMITS.md`). That is why the first pilot is small.

## The proposed pilot

A proposal, not an agreement. Details in `docs/PILOT_PROPOSAL.md`: a cohort of six to ten merchants, a 14-day window, a 24-hour repeat interval, a 5 QUSDC minimum, 30 QUSDC committed in total, success criteria written in advance (including what counts as a learning result rather than a failure). It asks for a funder wallet, a builder, a handful of merchants and three short interviews; it asks for no endorsement.

## How it could make money (hypotheses, none tested, no prices)

Managed programme subscriptions; enterprise evidence and reporting; analytics across programmes; custom checkout integrations; managed operations; and, in a later contract version only, an optional disbursement fee. The current contract takes no fee and will not be changed to add one. `docs/COMMERCIAL_STRATEGY.md` lists what would have to be learned for each.

## How adoption would start

One small, fully supported pilot with one ecosystem team; its evidence report published with consent, whatever it says; then two or three other ecosystems that have a stablecoin and a merchant-payment story, each needing its own deployment and review. **Until the first pilot produces data, Footfall has a verified mechanism and a usable interface and no customer.**

## The ask

Read the pilot proposal. If a growth team would run one programme of this size, tell us what would make it worth doing and what would make it a no.
