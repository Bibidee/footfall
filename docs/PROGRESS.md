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
- [ ] T1 write test on mainnet (needs funded key)
- [ ] T2 `approve` + `transferFrom` with exact balance deltas on mainnet QUSDC (needs funded key)
- [ ] T3 source verification on the QIE explorer (needs a deployment)
- [ ] T5 QIE Wallet signing (browser; Phase 2 UI)
- [ ] E3 Mainnet deployment and funded programme (needs key, QIE gas, QUSDC; gate G1 first)
- [ ] E4-E6 UI (Phase 2); E8 pilot and submission

## Decisions and deviations
See the Phase 1 completion report and `docs/KNOWN_LIMITS.md`.
