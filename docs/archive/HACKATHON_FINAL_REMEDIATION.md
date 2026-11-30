# Final release remediation: six findings, corrected

Recorded on 29 Nov 2026 against the reviewed commit `14830fd`. The corrections are implemented in commits `b3ec338`, `f898507`, `802e614` and `daac71d` on `main`, and two defects that only the production run against real mainnet data could show were fixed afterwards in `5803d69` and `925c959` (section 7); the deployed revision and the production checks are in [`RELEASE.md`](../RELEASE.md). **Status: all six corrected and tested. Documented limitations remain (section 8).**

## 1. Evidence snapshot consistency

**Problem.** `loadState` read the terms, roster, escrow, tiers, merchants, invoices and the block independently, so a payment, activation or claim landing while a page loaded could put two blocks' state side by side while the report claimed one snapshot block; history events could run past it; the caches were keyed by contract and programme only.

**Root cause.** Reads named no block; the "snapshot" was a label taken from a separate `getBlock` call.

**Change.** The snapshot block is chosen first (the latest, or a block the caller names), and its number, hash, timestamp and chain id are recorded. Every contract read names that block (`ReadAt { blockNumber }`, optional and backward compatible on all helper read methods). History is requested up to that block and anything beyond it is dropped (explorer and RPC paths). The block is read again afterwards: an unchanged hash is recorded (`hashRechecked`), a changed hash discards the read, a second read that cannot be made is recorded as not re-checked. A failed read is retried against a fresh snapshot up to three times and then thrown: **no other node's answer, cache entry or earlier state is substituted.** Caches are keyed by chain, contract and programme; a cached roster is immutable, and a cached paid invoice is reused only by a snapshot taken at or after its payment. The report carries `snapshot.{chainId, blockNumber, blockHash, blockTimestamp*, retrievedAt*, blockHashRechecked, scope}`; the scope text says that reading one block consistently is not finality. Pages print the block they were read at.

**Files.** `helper/index.ts`, `web/lib/data.ts`, `web/lib/history.ts`, `web/lib/report.ts`, `web/lib/useProgram.ts`, `web/lib/refresh.ts`, `web/components/programme/ReadStamp.tsx`.

**Tests.** `test/Snapshot.test.ts` (13 for the snapshot): every read pinned to the block; an activation landing mid-read, and a claim landing mid-read, not leaking in; an explicit past block read exactly; events after the snapshot excluded (state/history merge and the RPC log query); a bounded retry then an error, with no substitution; a transient failure retried against a fresh snapshot; a changing block hash refused; a missing second read marked honestly; unknown programme not retried; no cache leak across blocks, chains or contracts. Report metadata is asserted in `test/Report.test.ts`.

## 2. Evidence file checker scope and balance reconciliation

**Problem.** The checker said "Every check passed and the file agrees with the chain" after checking only that the terms and roster matched and that its own numbers added up. It did not compare balances, activation records or transactions with anything, and a historical balance could never be compared with the present.

**Change.** Six categories, each line labelled *Verified*, *Internally consistent*, *Mismatch*, *Not checked*, *Unavailable* or *Incomplete*: **A** document validity; **B** immutable terms and ordered roster (recomputed hash is *consistent*; equal to the contract is *verified*); **C** financial arithmetic (deposited = both rewards; earned + locked + claimed + refunded = deposited; remaining = earned + locked = deposited − claimed − refunded; the tier states must explain the money, which is exactly the contract's `escrow()` rule); **D** the money, tier states and activated count against the contract **at the report's own snapshot block**, never against the present, and where the node cannot answer, *Unavailable* with "Historical financial state not independently verified."; **E** each activation record and qualifying payment against the contract's merchant and invoice records, and each transaction reference against its receipt (exists, succeeded, emitted the cited event from this contract with the cited payer, amount, tier), at most 40 receipts per file, the rest *Incomplete*; **F** counts and intervals recomputable from the records. The old sentence is replaced: *"Immutable programme terms and roster agree with the blockchain. Financial arithmetic has been checked for internal consistency. Other evidence is independently verified only where explicitly indicated."*, plus a clause naming anything unavailable, incomplete or not checked.

**Files.** `web/lib/report.ts`, `web/components/report/FileChecker.tsx`, `test/Report.test.ts`, `scripts/e2e-ui.js`, `scripts/verify-mainnet-evidence.js`.

**Tests (18 new, 42 in the file).** Altered activation records (payer, amount, time, invoice); fabricated, wrong-event, wrong-payer, reverted and wrong-contract transaction references; wrong claim amount and tier; arithmetic that is consistent but false (caught only by the chain); impossible figures, each by name; a valid hash with false operational evidence; an unreadable historical block (unavailable, not mismatch, and not compared with the present); a legitimate historical file after the live state moved on (still verified); a wallet activated after the snapshot, and an omitted one; a different programme; an unreadable chain; the receipt bound.

## 3. Uncertain funding transaction messaging and recovery

**Problem.** After an unconfirmed creation, the page's allowance panel said "the programme was not created, so nothing has been taken from your wallet", which it could not know; a declined signature, a refused simulation and a missing hash shared one message; a reload lost the hash and offered a fresh form; the send-again control was always available.

**Change.** Distinct states and words for: declined in the wallet, refused by simulation (nothing submitted), no hash returned (nothing known to be sent; check the wallet), submitted and waiting, confirmed, mined and reverted, submitted but unconfirmable, and recovered after interruption. For the uncertain states the hash and explorer link stay, "Check this transaction" is the primary action, no message claims that no funds moved or no programme was created, nothing resubmits automatically, and the control to allow a new attempt appears only after a check has found nothing. The public hash is remembered per chain, contract, account and operation (a hash, a label and a time; expires in a week; no secret) so a reload comes back to the same uncertain state, looks it up once, and recovers the programme id and roster from the verified receipt and the contract. The approval panel says the creation is unconfirmed while it is, and offers to withdraw the approval only after a known failure. Applied to approval, creation, revocation, payment, claim, refund and invoice creation.

**Files.** `web/lib/tx.tsx`, `web/lib/txkind.ts`, `web/lib/txstore.ts`, `web/components/tx/TxButton.tsx`, `web/components/wizard/StageFund.tsx`, `web/app/(app)/create/page.tsx` and the pay, merchant and programme pages, `web/components/programme/Tiers.tsx`.

**Tests.** `test/TxRecovery.test.ts` (6): the store's contents, scope (another wallet, network, contract or action sees nothing), expiry, malformed and blocked storage, and the failure classifier. The browser suite exercises, on a local chain: a declined approval and a declined payment, a refused creation, receipt loss then recovery with the right programme id and exactly one programme, no duplicate, and the allowance messaging.

## 4. Programme refresh races and stale data

**Change.** `RefreshGate` issues a ticket per request; a ticket is current only while the identity on screen (contract and programme) is unchanged, so a slow answer for programme A after navigating to B, from another contract, or after unmount is dropped. Overlapping refreshes of the same programme join the one in flight. Chain state and history both carry tickets; history is requested to the state's own block. A failed refresh after a good one keeps the last good read, labelled *Out of date* with when it was read and its block, and retries on the next poll or on demand. A different programme starts from nothing. Cache keys include the chain and contract.

**Files.** `web/lib/refresh.ts`, `web/lib/useProgram.ts`, `web/lib/data.ts`, `web/components/programme/ReadStamp.tsx` and the pages that show it.

**Tests.** `test/Snapshot.test.ts` (5 for the gate): A then B, joined overlapping refreshes, different contract, unmount, failure not poisoning the next refresh. Chain and RPC failure then recovery, and no cross-contract cache use, are in the snapshot tests. **Not tested in a browser**: the hook's rendering under React's strict-mode double effects beyond what the existing browser suite exercises.

## 5. Funding relationship coverage and explorer errors

**Change.** Each payer is reported as *transfers read*, *inspected and empty*, *more transfers than were read*, *explorer unavailable*, *rate limited*, *error in a 200 answer*, *unreadable answer* or *not inspected (beyond the bound)*. A 200 response whose body carries an error (a string result, "NOTOK", a rate-limit message) is an error, not an empty list; a body that is not JSON or has no readable record is *unreadable*; unreadable records inside a usable answer are counted and ignored. The page lists exact counts for each, the 20-payer and 50-transfer bounds, and says that not finding a relationship is not evidence that none exists. A transfer in the same second as the first qualifying payment is described as "at or before" because the index shows time, not order within it. The observations stay observational: no ownership, fraud or intent is inferred.

**Files.** `web/lib/funding.ts`, `web/components/integrity/IntegrityView.tsx`, `test/Funding.test.ts`.

**Tests (10 new, 23 in the file).** Matches, empty, HTTP failure, 429, 200-with-error, malformed JSON, malformed structure, partly readable records, per-payer truncation, more than the maximum payers, partial success, total outage, same-second transfers, no explorer, and the coverage counts.

## 6. Documentation reconciliation

`README.md`, `JUDGE.md`, `docs/archive/HACKATHON_SUBMISSION.md`, `docs/DEPLOYMENT.md`, `docs/archive/DEMO_SCRIPT.md`, `docs/PITCH.md`, `docs/archive/PROGRESS.md`, `docs/KNOWN_LIMITS.md` and `docs/archive/HACKATHON_FINAL_REPORT.md` were corrected for the stale statements (main not pushed, production pending, preview-only, an old rollback target, old test counts); phases 01 to 08 are kept as written and labelled historical with a pointer to the current state; [`RELEASE.md`](../RELEASE.md) is the single authoritative release record.

## 7. Results

| Check | Result (29 Nov 2026) |
|---|---|
| Unit, integration, contract and fuzz (`npm test`) | **508 passing, 1 pending** (the live QIE ID check, which needs `LIVE=1`); was 456 before this work. The 52 new tests are in `Snapshot` 18, `TxRecovery` 6, `Report` 18, `Funding` 10 |
| Typecheck (root and `web`) | clean |
| Production build | succeeds; programme route first-load JS 241 kB (was 238 kB), report 248 kB |
| Browser suite (Chromium, seeded local chain, two nodes, accessibility scans) | **416 of 416** (was 414; the first run of this version failed 3: two stale message assertions and one persistent receipt that still said "Recorded"; fixed and re-run in full) |
| Responsive (29 routes and states at six widths) | **318 of 318** |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Secret scan of tracked files | nothing found; `.env` and key files not tracked |

**Two defects found only by running the new checker against settled mainnet programme #3 on the deployed site, and fixed:**

1. A refunded tier was treated as earned (`derived` reported a mismatch on a legitimate file). A refund is only possible for a tier that was never earned. The local fixtures only had unmet tiers, so no test caught it; a regression test now covers a settled programme (`5803d69`).
2. Transaction references were all reported *Unavailable* in the browser, because the viem receipt helper failed through the app's guarded transport. The raw `eth_getTransactionReceipt` answer is now used, and the browser suite requires the financial state, activation records and transactions to be *Verified* on the local chain (`925c959`). The earlier local suite had accepted "unavailable" for transactions; that assertion was too loose and is tightened.

The live check's phone step now brings the landing instrument into view before waiting for its replay to finish (on a phone the instrument starts when it scrolls into view; the previous deployment behaves identically, so this is a script assumption, not a regression).

Production checks are in `RELEASE.md`.

## 8. Limitations that remain

* **No external user.** Mechanism, not traction.
* **No independent audit.** The contract is unchanged by this work.
* **Not tested** in QIE Wallet itself, on real phones, or with screen readers.
* **Historical state depends on the node.** Public nodes often keep only recent state, so the checker may say *Unavailable* for the financial state of an old report; it then says so and does not compare with the present.
* **Receipts are read in a bounded number** (40 per file); larger files are *Incomplete*.
* **The funding lookup relies on one explorer index** and is bounded; its absence of a finding is not proof of absence.
* **A block read consistently is not final.** A reorganisation after retrieval is possible; the hash is re-read to narrow that window, not to close it.
* The QUSDC administrator risk, the narrow wedge, and the fact that the rule cannot tell a real sale from a staged one are unchanged (`docs/KNOWN_LIMITS.md`).
