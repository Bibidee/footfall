# Product

<!-- impeccable:product-schema 1 -->

Derived from the approved Footfall Build Specification (27 November 2026), not from a user interview. Anything marked "assumption" is a statement of the specification that has not been validated with real users.

## Platform

web

## Users

- **Funders**: ecosystem growth teams, accelerators and payment-dApp teams who want to pay a builder for an agreed adoption outcome instead of a wallet count. They fix the cohort, deposit the grant and, at the end, refund what was not earned.
- **Merchants** (the enrolled wallets): small businesses who have consented to a public roster. They create invoices and receive payments directly, usually on a phone.
- **Customers**: people who pay a merchant's invoice in QUSDC from a link or QR code, usually on a phone, often for the first time on QIE.
- **Builders**: the dApp team that integrates the checkout and is paid when tiers are earned. They cannot add merchants or create a counted invoice.
- **Reviewers**: hackathon judges and funders' analysts who inspect the fixed policy, the receipts and the settlement transactions, often within three minutes.

## Product Purpose

Make a growth grant a precise contract. The funder chooses who counts (a vetted, consenting cohort fixed before activity begins). The chain checks what they did (merchant-created invoices, settled in QUSDC, repeated after an interval). Money moves only when the agreed outcome is recorded on-chain. Success is a funder who can pay on an outcome they can verify, and a reviewer who can check every number against the chain.

## Positioning

Traction tools such as Q-Pulse report activity honestly, after the fact, about whoever showed up. Footfall lets a funder agree in advance what an enrolled merchant must actually do, and pays the builder only when the contract itself records it. There is no oracle, administrator, worker or upgrade path between the evidence and the payout.

## Operating Context

QIE mainnet (chain id 1990), settlement in QUSDC (6 decimals), QIE Wallet as the native wallet, a standard EIP-1193 wallet as fallback. Reviewers and customers arrive from links and QR codes, mostly on phones. Everything shown is read from contract state and events; there is no backend with authority.

## Capabilities and Constraints

- One non-upgradeable contract: programmes, rosters of 3 to 50 wallets, invoices, activation, two reward tiers, claim and refund. Deployed and source-verified on QIE mainnet at `0x5f76accd3f22a8d94e5b34f00858646717c6a471`.
- A programme is a window, a minimum payment, a repeat interval and two tiers. Terms freeze at funding.
- A wallet activates after two paid invoices at least the repeat interval apart. Each enrolled wallet counts at most once.
- The payer cannot be the merchant, the funder, the builder or any enrolled wallet.
- Proves policy compliance by enrolled wallets. Does not prove personhood, a real sale, independent counterparties or organic demand. Collusion and off-chain arrangements are not detected.
- QUSDC has a role-gated `burn(from, amount)`; its administrator (an externally owned account) can give anyone that power, escrow included, so keep deposits small. Not audited.
- QIE's public RPC under-estimates gas, so every write sets an explicit gas limit.
- Terms: "activated wallets", never "users" or "real people".

## Brand Commitments

The name is Footfall. Language is precise and plain; sentence case; buttons name their action; errors name the problem and the next step. The interface never claims more than the contract proves.

## Evidence on Hand

- A deployed, verified contract and one funded rehearsal programme (#1) on QIE mainnet: 2 of 3 enrolled wallets activated, tier 1 claimed (0.2 QUSDC), tier 2 refunded (0.3 QUSDC). It ran on wallets the builder controls with a 2-minute interval. It is a rehearsal, not traction, and must always be labelled that way.
- No independent funder, no pilot merchants, no testimonials, no usage metrics. Future work must not fabricate any.

## Product Principles

1. Show the evidence, not a summary of it. Every number is traceable to a receipt and a transaction.
2. Be exact about what is proven and what is not, wherever a number could be mistaken for more than it is.
3. The interface proposes; the contract decides. Nothing in the UI can change an outcome, so nothing in the UI should look like it can.
4. Irreversible money movement gets two clear steps, a plain-language preview of what will happen, and a reason when something is refused.

## Accessibility & Inclusion

WCAG 2.1 AA as the floor: 4.5:1 text contrast, visible keyboard focus, full keyboard operation, no meaning carried by colour alone, reduced-motion support, 44px touch targets on phones. Customers and merchants may be on older phones and slow connections, so the checkout is mobile-first and light.
