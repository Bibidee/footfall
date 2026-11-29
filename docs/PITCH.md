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

## Presentation structure (about five minutes, for judges or a growth team)

1. **The problem (45 s).** Adoption money is released on counts that are easy to inflate or misread.
2. **The mechanism (60 s).** A fixed cohort, one rule, the whole grant in escrow first, a builder paid only when the contract has recorded enough wallets as paid twice a set time apart.
3. **The proof (90 s).** Mainnet programme #3, a rehearsal: two wallets activated (177 s and 170 s against 120 s), tier 1 claimed, tier 2 refunded, the evidence report with its hash recomputed.
4. **What it does not prove (45 s).** One payer behind all five payments; the page says so and gives no score.
5. **Why it matters and what is next (60 s).** A thirty-QUSDC pilot with one ecosystem team; deposits kept small until an independent review.

## Questions a judge is likely to ask, and honest answers

**Can a builder manipulate it by controlling the wallets?** Yes, if it controls the merchants and the payers, it can make the payments itself. What the design does is make that cost something: every qualifying payment is real QUSDC moved to a merchant the funder chose, and the minimum payment sets a floor. The exposure simulator shows the ratio of the reward to the cheapest forcing cost *before* the funder commits, and the integrity page reports concentration (for example, one payer behind every payment) *after*. It reduces and exposes the risk; it does not remove it.

**What about collusion between the builder and the merchants?** The same answer, and the contract cannot see it. If merchants return the builder's money, the cost of forcing a tier falls to the fees. The simulator has a labelled *hypothesis* for that case. Choosing independent merchants is the funder's decision, made before the programme starts, and that is a trust the contract does not replace.

**How do you know a merchant is a real business?** We do not. The funder names the wallets. QIE ID names, where a wallet has one, are shown as evidence about the wallet, never as proof about a business.

**Does the rule tell a real sale from a qualifying payment?** No. It records that an invoice the merchant created was paid through the contract twice, a set time apart, each at least a minimum. A real sale and a staged one look the same on chain. The evidence report and the file checker verify the *record*, not the commerce.

**Why a blockchain?** Because the verifier of the milestone is the settlement itself: the payment that counts and the recorded activation are the same event, the money is committed before the outcome, and anyone can recompute the terms from a hash and read the result without trusting the funder, the builder or us.

**Why QIE?** Settlement is in QUSDC; payer and merchant names can be read as QIE IDs beside the address; the wallet is QIE Wallet where installed; history comes from the QIE explorer's index; and a Security page checks the live RPC, contract and token. QIEDEX, QIE Safe and oracles are not integrated, and QIE Wallet itself was not tested natively.

**How safe is the contract?** It is non-upgradeable, has no owner, administrator, oracle, pause or fee, and holds each programme's funds against exact arithmetic with a balance-delta check on every transfer. Its own tests cover 100% of lines and branches, a differential fuzz compares it with a model written from the specification, a mutation check kills every behaviour-changing mutant, static analysis shows no high or medium result, and the deployed bytecode equals the source. **It is not independently audited.** Keep deposits small.

**Can the terms change after funding?** No. They are stored at creation and bound by a hash of the chain, the contract, the programme id, the terms and the ordered roster; the evidence report and the file checker recompute that hash.

**What if QUSDC's issuer or administrator misbehaves?** That risk is outside the contract. The token's administrator is an externally owned account that could give an address the power to burn tokens, escrow included; today's only holder of that power burns only its caller's own tokens (re-verified 28 Nov 2026). The known-limits document says so, and it is why the first pilot is small.

**Is it sustainable? What is the business?** The contract takes no fee by design. Revenue, if any, would come from services around it (managed programmes, reporting, integrations). These are hypotheses with no tested price.

**What traction do you have?** None, and we say so: three mainnet rehearsals run by the builder. The path to traction is a small pilot with one ecosystem team, never artificial volume.

**How would you acquire the first customer?** By offering the pilot in `docs/PILOT_PROPOSAL.md` to ecosystem growth teams that already pay for merchant adoption, publishing the result with consent whatever it says.
