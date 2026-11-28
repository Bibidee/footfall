# Footfall contract: security self-review

**Read this first.** This is a thorough self-review done with tools and tests by the team that wrote the contract. It is **not an independent audit**. The build specification asks for an independent review before any deposit larger than a small pilot, and that has not happened. Nothing below should be read as a substitute for it. What this document does is show exactly what was checked, how, with what evidence, and where a reviewer should push hardest.

| | |
|---|---|
| Contract | `contracts/Footfall.sol`, 427 lines, SHA-256 `f7d9d1ed773f987d1894c4ace9239834cd25bde231aa1604008cb969bfb7dd0b` |
| Unchanged since | commit `a330631` (Phase 1); Phases 2 and 3 added tests, tooling and the web app only |
| Deployed | QIE mainnet (chain 1990) at `0x5f76accd3f22a8d94e5b34f00858646717c6a471`, source verified and fully matched on the explorer (Solidity 0.8.28, optimizer 200 runs, EVM `paris`, MIT) |
| Dependencies | OpenZeppelin Contracts 5.x (`SafeERC20`, `ReentrancyGuard`, `IERC20`) |
| Design | one immutable contract; no owner, no admin, no upgrade path, no pause, no fee, no oracle; the settlement token is fixed at deployment (QUSDC) |

## 1. What was done

| # | Method | Result | Evidence |
|---|---|---|---|
| 1 | Specification traceability: every rule in the build specification mapped to code and to at least one test | all mapped (table in section 3) | `test/Footfall.test.ts` |
| 2 | Static analysis: Slither 0.11.6, 102 detectors | 0 high, 0 medium, 5 low (block timestamp, intended), 2 informational | `docs/audit/slither.txt` |
| 3 | Unit tests (46) including hostile-token, reentrancy, fee-on-transfer, boundary-second and two-programme-isolation cases | all pass | `test/Footfall.test.ts` |
| 4 | Differential fuzzing: 30 seeded runs of 140 actions each. A reference model written from the specification (not from the code) predicts, for every action, whether it must succeed and what state results. After every action the contract's views are compared with the model and the invariants below are asserted | all pass; outcome floors enforced (see section 4) | `test/Fuzz.test.ts` |
| 5 | Mutation testing: 30 deliberate bugs injected one at a time; both the unit suite and the fuzz suite must fail | 29 of 29 behaviour-changing mutants killed by **each** suite; 1 equivalent mutant (explained) | `docs/audit/mutation-report.md`, `scripts/mutation-check.mjs` |
| 6 | Coverage (solidity-coverage) | `Footfall.sol` 100% statements, branches, functions and lines, by the unit suite alone | `docs/audit/coverage.txt` |
| 7 | Gas profile | `payInvoice` at most 152,625 gas, independent of invoice count and roster size | `docs/audit/gas-report.txt` |
| 8 | Real-chain rehearsals on QIE mainnet: scripted pilot (Phase 1) and a second programme run entirely through the production web interface (Phase 3) | all expected outcomes observed, including rejections | `deployments/pilot-qie-1990.json`, `docs/MAINNET_E2E.md` |

## 2. Invariants asserted after every fuzz action

1. `activatedCount` never exceeds the roster size, and equals the number of wallets the model marks activated.
2. Per programme, `claimed + refunded <= deposited`; both equal the model's totals.
3. `totalOpenLiabilities` equals the sum of the tiers that are still UNMET or EARNED, exactly.
4. The contract's token balance is at least `totalOpenLiabilities` and equals `deposits - payouts + direct donations`, exactly. Tokens sent straight to the contract never count and can never be withdrawn.
5. The funder's and builder's token balances equal the model's, so money only ever moves to the fixed beneficiary (claims) or the fixed funder (refunds) and never to the caller.
6. Each tier moves UNMET -> EARNED -> CLAIMED, or UNMET -> REFUNDED, and never any other way. An earned tier can never be refunded; a refunded tier can never be earned or claimed.
7. Per wallet: first-payment time, activation time, first and activating invoice ids and paid count match the model.
8. Payment gas does not grow with the number of invoices (no loop over invoices anywhere in a state-changing function).

Boundaries that the generator drills on purpose, at the exact second: first payment plus the interval minus one second (must not activate), exactly the interval (must), window start, the last valid second of the window (accepts a payment), the first invalid second (refuses payment and invoice creation), refund one second before the end (refused) and at the end (allowed). Payer exclusion is drilled with every excluded class (another enrolled merchant, the funder, the builder, the invoice's own merchant) against live invoices.

## 3. Specification traceability

| Rule | Code | Tests |
|---|---|---|
| Funder escrows exactly the tier total at creation; terms and roster are fixed forever; policy hash binds chain, contract, programme id, terms and roster | `createProgram` | "escrows exactly tier total...", "policy hash matches the published encoding", "reverts without approval / balance...", fuzz model |
| Roster of 3 to 50 distinct wallets, none zero, none the funder or the beneficiary; funder differs from beneficiary | `createProgram` | "rejects duplicate roster entry", "rejects zero / funder / beneficiary in roster", "enforces roster size 3..50" |
| Malformed policy is refused (zero amounts, bad window, interval not shorter than the window, thresholds not increasing) | `createProgram` | "rejects zero values and malformed policy" |
| Only enrolled wallets create invoices, only inside the window, never below the minimum | `createInvoice` | "enrolled merchant creates invoice...", "rejects zero / below-minimum...", "window boundaries: start inclusive, end exclusive", fuzz |
| Customers pay through the contract; the merchant receives the exact amount directly; merchants, the funder, the builder and every enrolled wallet cannot pay | `payInvoice` | "settles directly to the merchant...", "excludes self, funder, beneficiary and any enrolled wallet as payer", mutants M05-M08 |
| An activation is a second distinct paid invoice at least the interval after the first payment; each wallet counts once | `_applyActivation` | "early repeat does not activate...", "exact repeat boundary...", "ten extra payments... never exceed one activation", mutants M01-M04 |
| Money that does not arrive in full is refused (fee-on-transfer, short delivery) | balance-delta checks in `createProgram` and `payInvoice` | "rejects a fee-on-transfer token deposit", "wrong amount received (fee turned on after funding)..." |
| Tier earned exactly when the activated count crosses its threshold; claim is permissionless and pays only the fixed beneficiary; an earned tier is claimed once | `_applyActivation`, `claim` | "two activations earn tier 1 only...", "emits TierEarned on the crossing activation only", "claim before earned reverts; claim twice reverts...", mutants M15-M19 |
| After the end, an unmet tier can be refunded to the funder by anyone; never before the end, never an earned tier | `refund` | "refund: before the end reverts...", "refund exactly at end boundary...", mutants M11, M12, M18, M20 |
| No admin surface | whole contract | "no admin surface: contract exposes no owner / upgrade / withdraw functions" |
| Reentrancy through a hostile token cannot double-pay, double-claim or create a second programme | `nonReentrant` on every state-changing function | the four hostile-token tests |
| Programmes are isolated: an invoice, claim or refund of one never touches another | per-programme storage | "invoice of one programme cannot be paid through another", "claims and refunds across two programmes are independent" |

## 4. Fuzz coverage (so a green run cannot be vacuous)

The fuzz suite counts which paths the random walk actually reached and fails if any falls below a floor. Totals of the last full run (30 seeds, 140 actions each, three programmes per seed):

| Outcome | Count | Outcome | Count |
|---|---|---|---|
| invoices created | 824 | invoices rejected | 535 |
| payments accepted | 749 | payments rejected | 1,288 |
| activations | 207 | of which exactly at first payment + interval | 95 |
| repeat one second early (must not count) | 55 | payment in the last valid second | 40 |
| payment refused at exactly the window end | 14 | invoice refused at exactly the window end | 13 |
| tier 1 earned | 44 | tier 2 earned | 28 |
| claims paid | 72 | claims refused | 547 |
| refunds paid | 108 | refunds refused | 560 |
| refund exactly at the end | 37 | refund one second early (refused) | 30 |
| refund attempts on earned tiers (refused) | 80 | direct token donations | 121 |

The first version of this generator spent almost all its actions after the programme window had closed and activated a single wallet across 30 seeds. The coverage counters caught that; the generator was rebuilt until every path was reached.

## 5. Mutation testing

Thirty single-line bugs were injected into a copy of the contract (activation gap `<=` instead of `<`, one second early, interval measured from the latest payment, dropped `activated` guard, each payer exclusion removed, liability counter not reduced on claim or on refund, refund allowed early or refused at the end, window inclusive or exclusive at either edge, threshold off by one, tier 2 at tier 1's threshold, claim not marking the tier, refund paying an earned tier, payouts to the caller, minimum amount ignored or exclusive, invoices or payments outside the window, double payment, non-enrolled invoice creation, wrong tier amount, liabilities one unit short, paid count not recorded, activation counted twice). Full table: `docs/audit/mutation-report.md`.

* The unit suite fails on 29 of 29 behaviour-changing mutants, and so does the fuzz suite, independently.
* **M06 survives both and is equivalent**: removing `payer == inv.merchant` changes nothing, because an invoice's merchant is always enrolled and the enrolled-wallet check already refuses it. The explicit check is kept as defence in depth.
* The first run of this exercise found two real gaps in the *tests* (the fuzz suite let "funder may pay" and "enrolled wallet may pay" survive, and the unit suite let "paid count not recorded" survive). Both were fixed by adding a payer-exclusion drill and a paid-count test, and the whole exercise was repeated.

## 6. Static analysis (Slither)

* **Block timestamp (5 low):** the interval, window start, window end and refund gate compare `block.timestamp`. That is the specified behaviour. A block producer can shift a timestamp by seconds; the shortest real interval is 24 hours, the rehearsal presets are minutes, and the exact boundaries are tested to the second.
* **Cyclomatic complexity of `createProgram` (13):** informational; each branch is a validation rule with its own test.
* **`TOKEN` naming:** informational.
* No reentrancy, unchecked-transfer, arbitrary-send, delegatecall, selfdestruct, uninitialised-storage or access-control findings.

## 7. Observations a reviewer should weigh

| # | Observation | Severity | Status |
|---|---|---|---|
| O1 | **Token risk.** QUSDC has a `VAULT_ROLE` that can `burn(from, amount)` from any address without allowance, and the admin role can grant it. That could burn escrowed tokens. Footfall cannot defend against its settlement token. | Medium, external | Disclosed in `docs/KNOWN_LIMITS.md` and the UI; keep deposits small |
| O2 | **Payouts have no balance-delta check.** `claim` and `refund` use `safeTransfer`. If the token began taking a fee on transfer, the beneficiary would receive less than the recorded amount. Accounting stays correct because state is written before the transfer; deposits and payments *do* check exact deltas and would refuse to proceed. QUSDC charges no fee. | Low | Accepted; documented |
| O3 | **Sybil payers cannot be excluded on-chain.** Only known wallets are excluded; any other wallet can pay. A builder who funds fresh wallets can pay enrolled merchants itself. The cost to force tier k is at least `2 x minAmount x threshold_k` and goes to the merchants. | Design limit | The economic check is shown to the funder before funding |
| O4 | **Enrolled merchants can create unlimited invoices.** This costs them gas and cannot affect `payInvoice` (constant gas) or any other wallet. It used to slow the web dashboard, which read every invoice; fixed in Phase 3 (see `docs/PERFORMANCE.md`). | Low | Fixed in the UI; contract unchanged by design |
| O5 | **No upgrade, no pause, no recovery.** A defect cannot be patched; funds cannot be rescued by an admin because there is none. A fixed contract means a new deployment and migrating pilots. | Design | Stated to funders |
| O6 | **Tokens sent directly to the contract are unrecoverable.** They never count toward anything and have no withdrawal path. | Informational | Intended (no admin) |
| O7 | **Timestamps are the only clock.** Interval and window rely on the chain's block time. Chain stalls or reorderings near a boundary second change outcomes by that second. | Informational | Boundary behaviour is exact and tested |
| O8 | **The window may start in the past** (the specification says `start >= now`; the contract requires only `end > now` and `end > start`). A past start makes the programme active from the block it is created in. No activity can predate the programme, so no earlier evidence can count, and the tests themselves use `start = now`, which is already past when mined. | Informational (deviation) | Documented in `docs/KNOWN_LIMITS.md`; the contract is deployed and unchanged |

## 8. What this does not cover

* No formal verification and no symbolic execution. A reviewer with Certora, Halmos or Echidna/Medusa should be pointed at the invariants in section 2.
* The compiler and OpenZeppelin are trusted as published (Solidity 0.8.28 and OpenZeppelin 5.x). The mainnet bytecode was verified against this source by the explorer, and it also equals a fresh compile of this repository's source: `node scripts/verify-bytecode.js` (27 Nov 2026) found the code identical outside the nine immutable slots, all of which hold the QUSDC address, with the same compiler metadata hash (which covers every byte of the source and the settings).
* The web app, helper library and scripts are outside the contract review; they are covered by `docs/SECURITY.md`.
* Behaviour under a very different token (rebasing, pausable, blacklistable) was not studied beyond the cases above. Only QUSDC is supported.

## 9. Reproduce everything

```bash
npm ci
npx hardhat test                                  # 137 tests (+1 skipped live check): unit, web data layer, QIE ID, ids, replay, 30-seed fuzz
FUZZ_SEEDS=6 npx hardhat test test/Fuzz.test.ts   # a quicker fuzz run
npx hardhat coverage --testfiles "test/Footfall.test.ts"
REPORT_GAS=1 npx hardhat test test/Footfall.test.ts
node scripts/mutation-check.mjs                   # about 25 minutes; writes docs/audit/mutation-report.*
node scripts/verify-bytecode.js                   # read-only: the code on mainnet is this repository's compiled source
slither contracts/Footfall.sol ...                # exact command in docs/audit/slither.txt
```

## 10. Recommended next step

Commission an independent review of `Footfall.sol` and `docs/POLICY_ENCODING.md` before any deposit above the pilot size, and ask the reviewer to re-run section 9 and to extend the fuzz model rather than replace it.
