# Implementation progress

Phase 1 (initialisation and core implementation). Source of truth: the approved Build Specification.

## Checklist
- [x] Project structure, Hardhat + TypeScript + viem, lint, env template, .gitignore
- [x] E1 Contract: programmes, roster, invoices, activation, tiers, claim, refund, views, events
- [x] E2 Adversarial test suite (spec 9.3) and invariants, including hostile/re-entrant and fee tokens
- [x] E7 TypeScript helper: simulate-before-send, readable reverts, bounded log paging
- [x] Deploy script with token/decimals guards; local deployment verified
- [x] Read-only mainnet checks: chain id, QUSDC, `eth_getLogs` ranges (T1 read part, T2 read part)
- [x] Helper exercised end to end against a real JSON-RPC node (local hardhat node)
- [x] T2 / G1 on mainnet: real QUSDC `transfer` and `approve` + `transferFrom` with exact balance deltas (deployments/pilot-qie-1990.json `g1`)
- [x] T1 write path on mainnet: contract deployment and 25+ writes succeeded; `eth_getLogs` works at 10,000 blocks
- [x] T3 source verification: Footfall verified on the QIE explorer (standard-json-input via the Blockscout API)
- [ ] T5 QIE Wallet signing (browser; Phase 2 UI)
- [x] E3 Mainnet deployment (chain 1990): `0x5f76accd3f22a8d94e5b34f00858646717c6a471`, block 12204931
- [x] Funded rehearsal programme #1 on mainnet (own wallets, 2-minute interval, tagged rehearsal, NOT traction): non-roster invoice blocked, early repeat did not activate, 2 merchants activated, tier 1 claimed (0.2 QUSDC to builder), early refund blocked, tier 2 refunded (0.3 QUSDC to funder), escrow 0. Gate G4 mechanics demonstrated; G2 (independent pilot) is NOT met
- [x] Phase 2 UI (Next.js + Tailwind in `web/`): E4 create programme, E5 merchant view + checkout (`/pay/[programId]/[invoiceId]`, QR/link), E6 dashboard + evidence view, integrate page
- [x] Browser end-to-end test against a local chain (`scripts/e2e-ui.sh`, 21 checks)
- [ ] Optional/cut-line items not built: QIE ID labels (`qie_reverse_lookup`), Safe path, CSV export
- [ ] E8 pilot, rehearsal, video, submission; production deployment (not started)

## Decisions and deviations
See the Phase 1 completion report and `docs/KNOWN_LIMITS.md`.

## Mainnet findings (27 Nov 2026)
* QIE's public RPC under-estimates gas. A QUSDC `transfer` and `Footfall.createProgram` both ran out of gas with the
  estimated limit and reverted (no funds lost; the failed `createProgram` tx is
  `0xd2a879d1f44ff5667468c950be793b223ddf73c0b7f8688f7f321e7974a3fbee`). The helper now sets an explicit gas limit
  (per-function floor and buffered estimate); unused gas is refunded.
* Hardhat's own provider and `hardhat verify` do not use the sandbox proxy, so deployment and verification are done by
  `scripts/mainnet.ts` (viem + Blockscout API). Same bytecode and compiler settings.
* Rehearsal numbers are not traction and must never be presented as such.

## Phase 2 (premium interface): implemented and verified
Approved direction: "The Tally" (`docs/design/DIRECTION.md`, `direction-board.png`). Evidence: `docs/design/TEST_REPORT.md`.

- [x] Design system: tokens, type, spacing, depth, motion, components (`docs/design/DESIGN_SYSTEM.md`, `DESIGN.md`, `PRODUCT.md`, `.interface-design/system.md`)
- [x] Tailwind 4, self-hosted fonts, shadcn primitives re-skinned to the system
- [x] Pages: landing with the live ledger, create programme, programme dashboard (ledger, tiers, escrow, fixed policy, activity, deep-linkable evidence), merchant console (invoice, link, QR), checkout (two-step, mobile-first, receipt), integrate, not-found and error
- [x] Motion: ledger entrance, counter, transaction state on the control, disclosure, native route transitions, reduced-motion path (`docs/design/MOTION_REVIEW.md`)
- [x] Browser suite: 65 checks (flows, keyboard, focus, reduced motion, overflow at 375/768/1280, touch targets, axe, console, network hosts)
- [x] Read-only verification against QIE mainnet: 16 checks, UI matches an independent chain read
- [x] Critique, audit and guideline reviews with fixes (`docs/design/CRITIQUE_AND_AUDIT.md`); resource utilisation (`docs/design/RESOURCES.md`)
- [x] Gas: helper sets explicit limits (QIE RPC under-estimates)

### Outstanding after Phase 2
- [ ] QIE Wallet signing in its own browser (spec T5); the tests use an injected EIP-1193 shim
- [ ] Real-device testing (sticky hover, tap delay, safe areas, keyboard) and a screen-reader pass
- [ ] Performance: split viem and the helper off static pages; measure on a mid-range phone
- [ ] Optional/cut-line: QIE ID labels, Safe path, CSV export
- [ ] Pilot with an independent funder (gate G2), recording, submission, and any deployment of the web app (not started)
