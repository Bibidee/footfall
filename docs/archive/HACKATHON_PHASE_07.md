# Phase 07: security review, reliability and the production gate

> **Historical record (phase 07).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 29 Nov 2026. **Status: passed with documented limitations. The reviewed build was not deployed to production, because that needs the owner's explicit confirmation of the exact commit (section 12).** Nothing here changes the deployed contract, spends funds or signs a transaction.

## 1. What this phase decided, and what it changed

* **The deployed contract is kept exactly as it is** (SHA-256 `f7d9d1ed…dd0b`, unchanged since the first audit). A second reading of all twenty areas in the directive found no defect that requires a change (section 2), so no replacement, no new deployment and no evidence migration is proposed.
* **What changed in the application:**

| Directive | What now exists | Where |
| --- | --- | --- |
| 07.3 Solvency | The escrow card names the block and its time it was read at, says whether independent nodes confirmed it, shows **no verdict** when nodes contradict each other, and on a deficit gives the exact amount, advises against more funding and says what to do. Exposes exact figures as data attributes | `web/components/programme/SolvencyCard.tsx`, `web/lib/solvency.ts` |
| 07.5 RPC reliability | Every read goes through a guarded, failing-over transport: right chain checked before a node is believed, a lagging fallback refused, bounded attempts and timeouts, reverts never taken for outages, a failed read never turned into an empty answer. The escrow is cross-checked across nodes at one block | `web/lib/rpc.ts`, `web/lib/config.ts`, `web/lib/wallet.tsx`, `web/next.config.mjs` |
| 07.5 | The Security page lists the nodes it reads from and asks them again on demand | `web/components/shell/RpcCard.tsx` |
| 07.6 Transactions | Every contract and token error has a plain message, including the token's own errors (matched by selector) and a wallet's refusal; the gas floors and buffers are tested | `helper/index.ts`, `test/Helper.test.ts` |
| 07.8 Performance | The dashboard's four secondary tabs are fetched when chosen, not with the page | `web/app/(app)/program/[id]/page.tsx` |
| 07.4 Token risk | Wording corrected everywhere to what was verified on the chain on 28 Nov 2026 | `docs/KNOWN_LIMITS.md`, `docs/SECURITY.md`, `README.md`, `PRODUCT.md`, the Security page and the review stage |
| Limits | Three new documented limitations (fallback nodes are not independent, the escrow figures lag two blocks, finality was not tested) | `docs/KNOWN_LIMITS.md` |

## 2. Renewed contract review

`contracts/Footfall.sol` is unchanged since the first audit (SHA-256 `f7d9d1ed…dd0b`, 427 lines; the same hash is recorded in `docs/AUDIT.md`). The deployed contract at `0x5f76…a471` is source-verified and fully matched on the explorer. This is a second reading of that code against the twenty areas in the directive, by the party that wrote it, with tools and tests. **It is not an independent audit**, and the recommendation stands: an independent review before any deposit above pilot size (`docs/AUDIT.md`).

| # | Area | What the code does | Evidence |
|---|---|---|---|
| 1 | Programme creation | Validates in a fixed order (beneficiary, window, interval, minimum, roster size, tiers, roster entries), stores the terms, computes the hash from the stored terms, then pulls the deposit and checks it arrived in full. Any failure reverts the whole call, so no programme exists without its deposit | `Footfall.test.ts` creation cases; `Wizard.test.ts` differential: 400 generated programmes, 78 accepted and 322 refused identically by the app and the contract, 0 disagreements; `Review.test.ts` widest window |
| 2 | Roster validation | 3 to 50 wallets; zero address, funder, beneficiary and duplicates refused | `Footfall.test.ts`; fuzz |
| 3, 4 | Fixed beneficiary and funder | `claim` pays only `terms.beneficiary` and `refund` only `terms.funder`; there is no setter. The caller of either gains nothing | fuzz invariant (balances equal the model's); `Lifecycle.test.ts` settles from an unrelated account |
| 5 | Token approvals | The contract calls `transferFrom` only on `msg.sender` (the funder creating, the payer paying) and never calls `approve`. Allowances belong to the caller; the app asks for the exact amount and offers to withdraw one that was not used (`revokeAllowance`) | `Footfall.test.ts`; `Lifecycle.test.ts`; browser: "approves exactly the deposit, not an unlimited amount", "the approval can be withdrawn" |
| 6 | Exact balance-delta checks | A deposit or a payment that arrives short or long is refused (`UnexpectedDepositReceived`, `UnexpectedAmountReceived`). **Payouts (`claim`, `refund`) do not check the delta**: they use `safeTransfer` and rely on the token | fee-on-transfer tests; documented in `KNOWN_LIMITS.md` |
| 7 | Invoice creation | Enrolled wallets only, inside the window, at or above the minimum. The number of invoices a wallet can create is not bounded by the contract; every page in the app is bounded independently (`LIMITS`) | the spam programme in the browser suite (228 invoices): a dashboard reads it in 46 RPC calls against 27 for a quiet programme (`docs/PERFORMANCE.md`) |
| 8 | Payer restrictions | A payer cannot be the invoice's merchant, the funder, the beneficiary or any wallet enrolled in **that programme**. Two properties the specification leaves to the code are pinned by tests so the documentation cannot drift: the same wallet may make both qualifying payments of a merchant, and an enrolled wallet may pay in a programme where it is not enrolled | `Review.test.ts` (2 tests) |
| 9 | Duplicate payment | `paid` is set before the transfer; a second `payInvoice` reverts `InvoiceAlreadyPaid`; all state-changing functions are `nonReentrant` | `Footfall.test.ts`; hostile-token tests |
| 10 | Activation counting | A wallet is counted once; `paidCount` counts every paid invoice; ten extra payments never produce a second activation | `Footfall.test.ts`; fuzz invariants |
| 11 | Repeat-payment timing | Activates when `block.timestamp >= firstPaidAt + minGap`; the exact boundary second activates and one second earlier does not. Block timestamps can be moved by a block producer by seconds, so an interval is a policy, not a clock | boundary tests; the fuzz generator drills the exact second |
| 12 | Programme timing | Start inclusive, end exclusive. **Deviation from the specification, documented**: `start` may already be in the past | `Footfall.test.ts` window boundaries; `KNOWN_LIMITS.md` |
| 13 | Reward eligibility | Thresholds strictly increase and cannot exceed the roster; one activation advances the count by one, so a tier is earned exactly when its threshold is reached | `Footfall.test.ts`; fuzz |
| 14 | Claim restrictions | Permissionless, EARNED tier only, once, to the fixed beneficiary; the state is set to CLAIMED before the transfer | tests; reentrancy tests |
| 15 | Refund restrictions | Permissionless, only after the end, UNMET tier only, to the fixed funder; an earned tier can never be refunded and a refunded tier can never be earned | tests; fuzz |
| 16 | Reentrancy | `nonReentrant` on all five state-changing functions. Four hostile-token tests re-enter `payInvoice`, `createInvoice`, `claim`, `refund` and `createProgram` from inside a token transfer and each settles exactly once. Read-only reentrancy through a view is not reachable with a token that has no transfer hooks, which is true of QUSDC | `Footfall.test.ts` ("hostile token") |
| 17 | Accounting invariants | `totalOpenLiabilities` equals the sum of tiers still UNMET or EARNED; `escrow().remaining == earned + locked`; the contract's balance is at least the liabilities. **Tokens sent straight to the contract are never counted and cannot be withdrawn** (a test: a donation before, during and after programmes changes nothing and stays stranded) | fuzz invariants; `Review.test.ts` |
| 18 | Policy hash | `keccak256(abi.encode(chainid, address(this), programId, terms, roster))`; recomputed in the app and compared with the contract on every programme, and the same function is exercised against the real contract | `Policy.test.ts`; `Report.test.ts` |
| 19 | Token assumptions | A six-decimal ERC-20 with no fee on transfer, no rebase, no transfer hooks and no blacklist. QUSDC was read from its verified source again for this phase: section 4 | explorer source; on-chain reads |
| 20 | Integer boundaries | Rewards and a minimum of 2^128 − 1 are escrowed, earned, claimed and refunded exactly; a window of `[0, 2^64 − 1)` with an interval of 2^64 − 2 is accepted and an interval equal to the window is refused; an amount of 2^128 is refused at the ABI boundary instead of wrapping to zero; ids beyond the counter are unknown. The two `unchecked` counters (`invoiceCount`, `paidCount`) would need 2^64 and 2^32 paid invoices to wrap | `Review.test.ts` (4 tests) |

**Differences between what the code does and what a reader might assume** (all documented, none a defect): the window may start in the past; the same wallet can make both qualifying payments (the integrity page reports it for every activation); the payer exclusion is per programme; stray tokens are stranded; payouts rely on the token. **Result: no defect was found that requires a change to the contract, and none is proposed.** The dominant risk to funds is not in this contract but in the settlement token's administration (section 4).

## 3. Escrow solvency monitoring (07.3)

**What it reads.** The contract's actual token balance (`balanceOf(contract)` on the settlement token) and `totalOpenLiabilities()`, both **at one block**: the lowest head any answering node reports, minus two (a block every live node already has, so that two nodes can be compared on the same block). The arithmetic is exact integers (`bigint`). The card shows the contract's holdings, what it records as owed, the surplus or the deficit, the snapshot block (linked to the explorer) and its chain time, when the check was made, and the **data availability**: *confirmed by independent nodes*, *one node only*, or, when the nodes' answers differ, *no verdict*.

| Situation | What the page does |
| --- | --- |
| Nodes agree (same block hash, same figures) | Shows the figures, "Confirmed by independent nodes", the block and its time |
| Only one node answers, or only one is on the right chain | Shows the figures and says **"One node only"**, naming the node |
| Nodes contradict each other (a different block hash or different figures for the same block) | **Shows no figure.** "Escrow solvency: no verdict". Says the nodes contradict each other, advises against depositing until explained, names each node and what it said, and offers to check again |
| No node can answer at one block | An error that says **this says nothing about the escrow itself**; never a solvent display |
| Holdings are below what is owed | Shows the exact deficit as a deficit, in an alert: *do not deposit more and do not fund a new programme until this is explained*; programme terms and earned rewards are unchanged on the chain, but the tokens to pay them are short, and a claim or refund asking for more than the contract holds fails while others succeed for as long as the balance lasts; the token's administrator can give any address the power to burn (section 4); **this page cannot stop anyone from calling the contract and has no emergency control**; what to do (compare the balance with `totalOpenLiabilities` on the explorer, tell the funder and the builder, approve no more than a payment needs) |

There is no pause, freeze or emergency button anywhere in the interface, and the card says so. **Where it appears:** the Security page, the application home, the programme-creation review stage and every evidence report.

**Tests.** `Lifecycle.test.ts` reads the solvency of a real contract at every stage of a programme and compares it with the chain exactly. `Rpc.test.ts` drives the cross-check with scripted nodes (agree; same block read on every node; a contradiction in the figures; a contradiction in the block hash with equal figures; one source; a wrong-chain node left out; nothing answers; at most three nodes). The browser suite (blocks P1 to P6, section 10) runs the real page against two nodes it controls: both healthy, the configured one unreachable, a fallback on another chain, **two nodes contradicting each other**, none answering, and **an actual deficit** created by moving tokens out of the contract on the local chain and then back.

## 4. The settlement token's issuer risk, re-verified (07.4)

Read on 28 Nov 2026 from the explorer's verified source and from the chain (blocks 12,243,676 to 12,243,683), not from memory.

* **QUSDC** `0x3F43…5DA5` is `ERC20` plus OpenZeppelin `AccessControl`, Solidity 0.8.20, six decimals, no `permit`, no pause, no blacklist, no fee on transfer, no hooks. Its constructor grants `DEFAULT_ADMIN_ROLE` to the deployer. `mint(to, amount)` and `burn(from, amount)` are both `onlyRole(VAULT_ROLE)`, and **`burn` takes the account to burn from with no allowance check**.
* The explorer's log index shows two role events in the token's life and none since: `DEFAULT_ADMIN_ROLE` to `0xe1ac…8D28` (block 5,244,996) and `VAULT_ROLE` to `0xdC20…3D45`, granted by that admin (block 5,245,201). No role was ever revoked and no role admin was changed. On chain at the snapshot block both grants are still in force, the admin does not hold `VAULT_ROLE`, and the vault does not hold the admin role.
* **`0xdC20…3D45` is `QUSDVault`**, a verified contract of 2,792 bytes with no administrative functions. `depositAndMint(amount)` pulls WUSDC (`0xA6d5…26cB`, six decimals) from the caller and mints the same amount of QUSDC to the caller; `burnAndWithdraw(amount)` burns **the caller's own** QUSDC and returns WUSDC. At block 12,243,683 its own check `invariantHolds()` was true: 9,041,288,928 base units (9,041.288928) of WUSDC held, equal to QUSDC's total supply.
* **`0xe1ac…8D28` is an externally owned account** (no code at the address). Whoever holds its key can call `grantRole(VAULT_ROLE, anyone)` at any moment, including to itself, and the holder of that role can `burn` any address's QUSDC, Footfall's escrow included, or `mint` without limit. Whether that key is held by one party or by several (an MPC or hardware arrangement) is not visible on chain.

**What this means, stated precisely.** Today's `VAULT_ROLE` holder cannot burn Footfall's escrow: the vault burns only what its caller owns. The token contract itself does not stop its administrator from changing that. QUSDC's documentation says no single entity can arbitrarily burn user funds; that is a statement about how the system is operated, and it is **not enforced by the token's code**, which is what the facts above show. Footfall's own immutability does not remove this: a burn of the escrow would leave `totalOpenLiabilities` above the contract's balance, claims would start to fail for whoever comes last, and nothing in Footfall could prevent or repair it. The solvency card reports exactly that condition. **The recommendation stays in force: keep deposits to a small pilot until an independent review of the contract and a decision about this dependency.** Every disclosure was kept; the wording in the Security page, the review stage, `docs/KNOWN_LIMITS.md`, `docs/SECURITY.md`, `README.md` and `PRODUCT.md` was corrected to say what was verified instead of a shorter simplification.

## 5. RPC reliability (07.5)

**Review.** Every read in the application (contract state, token balances, receipts, history) goes through one transport, built once in `web/lib/wallet.tsx`. Historical events come from the explorer's index first and from bounded RPC log windows second; that path was reviewed and is unchanged.

**Design** (`web/lib/rpc.ts`, 20 unit tests with scripted nodes):

| Layer | Rule |
| --- | --- |
| **Guard** (each node) | Before a node answers anything it must report the chain this build is for (`eth_chainId`), once; a node on another chain is refused and remembered for the life of the page. A fallback node that is more than 25 blocks behind the newest head any node has reported is not allowed to answer, and is re-checked after 30 s. The configured node is not height-checked (nothing to compare it with) |
| **Failover** | The node that answered last is asked first. A node that did not answer (timeout, connection failure, an HTTP error) is skipped; attempts are bounded (every node once, at least two), with a 150 ms pause and an 8 s timeout per request. **A node that did answer is believed:** a revert, a bad parameter or an unknown method would get the same answer anywhere, and is returned as it is (QIE's nodes say code 3, "execution reverted"; a local test node says "Transaction reverted" and the wording counts too). If no node answers the result is an error that lists each node's problem and says it is a connection problem and not information about the chain. **A failed read is never turned into an empty one** |
| **Cross-check** (the escrow) | Up to three nodes are asked the same question at one block and compared on that block's hash and on the figures. Four distinct outcomes: *agreed*, *one source only*, *disagree* (nothing is shown as true) and *unavailable*. Figures are never averaged or picked between |

**Configuration.** QIE Mainnet reads from the configured `NEXT_PUBLIC_RPC_URL` (default `rpc1mainnet.qie.digital`) and falls back to `rpc5mainnet.qie.digital` then `rpc2mainnet.qie.digital`; `NEXT_PUBLIC_RPC_FALLBACK_URLS` replaces the list (empty switches fallbacks off). **Every node is named in the Content-Security-Policy**; none is allowed by wildcard, and the build refuses a malformed value. The five official nodes were compared on 28 Nov 2026: all reported chain 1990, heads within two blocks of each other, an identical block hash at a pinned block and an identical Footfall code length (10,543 bytes), and all enforced the 10,000-block `eth_getLogs` limit the application already respects (`rpc5` was fastest, about 0.43 s per call from the test container). **These are all QIE's own nodes; their agreement is not independent verification of the chain** (`docs/KNOWN_LIMITS.md`).

**Log-query safeguards preserved.** Ranges are clamped to the head (the node quirk of returning an empty list for a `toBlock` beyond it is emulated in the data-layer tests), windows are at most 10,000 blocks, queries are bounded, events are de-duplicated, and unavailable or truncated history is reported as incomplete rather than as "no activity" (`History.test.ts`, the coverage panels, the browser suite).

**Browser evidence** (suite blocks P1 to P5, section 10): with both nodes healthy the Security page lists both as answering and in agreement; with the configured node unreachable the programme list, a programme page and the escrow card are served from the fallback and the card says **one node only**; a fallback reporting another chain is shown as not usable, with the reason; two nodes that contradict each other produce **no verdict and no figures** while the rest of the application keeps working, and the next check returns the figures once they agree; with no node answering, the list says it could not be read (not "no programmes") and the escrow card says it could not check, **never a solvent display**.

## 6. Transaction reliability (07.6)

Every financial write goes through `helper/index.ts` (`Footfall.write`: simulate, estimate, send with an explicit gas limit, wait for the receipt, check its status) and the page's `useTx` state machine. Writes reviewed: approve, revoke an approval, create a programme, create an invoice, pay an invoice, claim, refund.

| Requirement | How it is met | Evidence |
| --- | --- | --- |
| Input validation | The wizard mirrors the contract's checks (differential: 400 generated programmes, 0 disagreements); amounts are parsed strictly into base units; ids are bounded to what the contract can hold | `Wizard.test.ts`; browser "an invoice id beyond uint64 is 'not valid'" |
| Correct account and chain | Immediately before anything is asked of the wallet, `assertCurrent` compares the wallet's account and network with what the page shows and refuses in words if they differ | browser: "pressing Approve after the wallet changed account is refused in words and nothing is sent", the same for the network |
| Exact token amounts | The approval is for exactly the amount needed, never unlimited; an unused approval can be withdrawn (`approve(0)`) | browser: "approves exactly the deposit, not an unlimited amount"; "the approval can be withdrawn" |
| Simulation | Every write is simulated against the node first; a call that would revert is refused before the wallet is asked, in the contract's own words | `Lifecycle.test.ts` refusals; `Helper.test.ts` (this phase) |
| Clear wallet confirmation | The button says what is waiting for the wallet; the wallet shows the call it will sign | browser suite |
| Explicit transaction state | `idle`, `wallet`, `pending` (hash known), `confirmed`, `error`, **`uncertain`** (broadcast, then the page lost track of it) | `web/lib/tx.tsx` |
| Receipt verification | A transaction is confirmed only when its receipt says success; a mined failure is a definite `error` with its hash and the statement that gas was spent and nothing moved | `Helper.test.ts` |
| Rejected signature | Says plainly that the person declined and **nothing was sent**, and leaves the control usable with no automatic retry. (This phase: the message no longer shows the wallet library's raw wording) | browser: "the interface says nothing was sent and gives the wallet's reason", "the control is usable again (no automatic retry happened)"; `Helper.test.ts` |
| Pending transactions | While waiting the control is disabled and an explorer link is offered | browser |
| Uncertain outcome | When the receipt query fails or times out after broadcast, the page says it does not know, **disables the send button**, offers "check again" and an explorer link, and never offers to send the same transaction again until the person has checked | browser: "while unconfirmed the create button is disabled and an explorer link is offered", "checking again while the page still cannot read receipts keeps it unconfirmed" |
| Account and network changes | The page follows the wallet's account and network events, and re-checks them before each write | browser wallet blocks |
| No unintended rebroadcast | There is no retry loop around a send; a failure before a hash exists is `error` and nothing was sent; a failure after a hash exists is `uncertain` | `web/lib/tx.tsx` (one `running` guard per transaction) |
| Gas | QIE's public RPC under-estimates gas (a QUSDC transfer and `createProgram` ran out of gas on mainnet with the estimated limit), so every write carries a per-function floor and a 1.5× + 50,000 buffer; unused gas is refunded. The floors are the tested ones, not guesses | `Helper.test.ts` (4 tests): floors per function, buffer, roster-sized floor for `createProgram`, never below either |
| Errors in words | All 24 errors in the contract's ABI have a message (two were missing: `ReentrancyGuardReentrantCall`, `SafeERC20FailedOperation`); the settlement token's own errors, which are not in that ABI and used to appear as a raw selector, are matched by selector (`ERC20InsufficientBalance`, `ERC20InsufficientAllowance` and four more) | `Helper.test.ts`: 21 tests, **11 of which fail against the previous helper** |

**Finality.** The page treats a transaction as confirmed when a node returns a receipt with a success status (one confirmation). QIE's finality and reorganisation behaviour were not tested or assumed; this is stated in `docs/KNOWN_LIMITS.md`.

## 7. Frontend security (07.7)

No server endpoint, backend or authentication was introduced.

| Area | Finding |
| --- | --- |
| **Content-Security-Policy** | `default-src 'self'`; `script-src 'self' 'unsafe-inline'` (no `eval` in production); `style-src 'self' 'unsafe-inline'`; `img-src 'self' data:`; `font-src 'self'`; `connect-src` the app, the RPC nodes, the explorer's index and QIE's name lookup, each named; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests` on an https RPC. **The one weakness, unchanged and documented:** `script-src` keeps `'unsafe-inline'` because Next.js writes inline bootstrap scripts and a nonce would make every page render on demand. It was not weakened further to add the fallback nodes: each is added by name |
| **Other headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security` for two years, and no `X-Powered-By` |
| **Third-party network destinations** | Only the app, the RPC nodes, the explorer's index and QIE's name lookup. The browser suite fails if any other host is contacted (CDN, analytics, fonts); the mainnet read-only verification lists the hosts it saw. Fonts are self-hosted |
| **Untrusted blockchain text** | Rendered only as React text. A search of the web code finds **no** `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function`. Invoice references are shown as a hash, never as free text; QIE ID names are shown only if plain ASCII; every CSV cell a spreadsheet could read as a formula is made inert |
| **External metadata** | None is fetched: no remote images, fonts or token lists |
| **QIE ID names** | Looked up only for an opened wallet or the connected one, one address per request, shown beside the address, never used for a decision; a name that fails ASCII validation is not shown; the service being down changes nothing else (`QieId.test.ts`, browser block Q5) |
| **User input and URLs** | Programme and invoice ids are parsed as strict decimal and bounded to what the contract can hold; wallet inputs are validated as addresses or names; the only navigation built from typed input is `/program/<digits>/report`, checked against `^[1-9]\d{0,9}$`; every external link is a constant (the explorer, the repository, QIE's documentation) and carries `rel="noreferrer"`; a transaction link is built from a 66-character hash taken from the chain |
| **Dependency integrity** | `package-lock.json` is committed. `npm audit --omit=dev` (what ships): **0 vulnerabilities** on 29 Nov 2026. The full audit lists 46 (26 low, 12 moderate, 8 high), all inside the Hardhat build and test toolchain, which is not shipped and runs only on trusted input |
| **Environment variables** | The application reads only `NEXT_PUBLIC_*` variables (twelve, none secret); a build with a malformed value fails; `.env` files are ignored by git |
| **Secrets** | No tracked file named like a key store or `.env`; no private-key assignment, PEM block or mnemonic in the tracked tree or in any of the 31 commits of the history (searched with `git grep` and `git log -G`). The rehearsal wallets' keys live in an ignored local file that was never committed |
| **Transaction links** | Built from the explorer constant and a chain-supplied hash; the browser suite and the mainnet check confirm every activity row and every qualifying payment links to a real transaction |

## 8. Performance (07.8)

Measured on 29 Nov 2026 with `scripts/perf-ui.js` against a production build on the seeded local chain (Chromium; the median of three loads per page for the desktop and phone profiles and of two for the slow profile; the phone profiles slow the CPU 4×, and the slow profile adds about 1.6 Mbit/s with 150 ms of latency, the usual "slow 4G" figures). These are lab figures from one machine; they show relative cost, not what a visitor on a real phone will see.

**First-load JavaScript** (the Next.js build output with the QIE Mainnet configuration; shared by every route: 115 kB):

| Route | Phase 06 build | Now | Change |
| --- | --- | --- | --- |
| Landing `/` | 204 kB | **207 kB** | +3 kB |
| `/app` | 193 kB | **197 kB** | +4 kB |
| `/app/merchant` | 185 kB | **188 kB** | +3 kB |
| `/app/programmes` | 189 kB | **191 kB** | +2 kB |
| `/app/reports` | 204 kB | **206 kB** | +2 kB |
| `/consent` | 185 kB | **188 kB** | +3 kB |
| `/create` wizard | 223 kB | **226 kB** | +3 kB |
| `/integrate` | 132 kB | **132 kB** | +0 kB |
| `/pay/…` checkout | 193 kB | **196 kB** | +3 kB |
| `/program/[id]` dashboard | 253 kB | **238 kB** | -15 kB |
| `/program/[id]/integrity` | 230 kB | **233 kB** | +3 kB |
| `/program/[id]/merchant` | 224 kB | **228 kB** | +4 kB |
| `/program/[id]/report` | 239 kB | **243 kB** | +4 kB |
| `/programmes` explorer | 190 kB | **192 kB** | +2 kB |
| `/security` | 188 kB | **192 kB** | +4 kB |
| `/simulator` | 148 kB | **148 kB** | +0 kB |

The dashboard was the heaviest route in Phase 02 (251 kB, "lazy-loading its tabs is a Phase 07 task"). Its four secondary tabs (cohort, integrity, policy, reports) are now fetched when chosen, with a skeleton while they arrive; the browser tests wait for them. The Overview tab, which is what a visitor opens, is unchanged.


**desktop**

| Page | LCP | FCP | CLS | Long-task time over 50 ms | JS transferred | Requests | DOM nodes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| landing | 372 ms | 124 ms | 0 | 0 ms | 296 kB | 51 | 1030 |
| programme | 392 ms | 148 ms | 0 | 0 ms | 354 kB | 67 | 741 |
| create | 132 ms | 132 ms | 0.001 | 1 ms | 330 kB | 56 | 306 |
| checkout | 132 ms | 132 ms | 0 | 4 ms | 271 kB | 60 | 128 |
| integrate | 120 ms | 120 ms | 0 | 0 ms | 330 kB | 54 | 500 |
| evidence report | 380 ms | 144 ms | 0 | 0 ms | 353 kB | 72 | 818 |
| integrity | 364 ms | 128 ms | 0.05 | 0 ms | 355 kB | 66 | 599 |
| security | 116 ms | 116 ms | 0.013 | 0 ms | 330 kB | 67 | 385 |
| simulator | 124 ms | 124 ms | 0 | 0 ms | 330 kB | 54 | 342 |
| 50-wallet cohort | 408 ms | 128 ms | 0 | 0 ms | 354 kB | 66 | 2380 |
| 228-invoice spam programme | 384 ms | 124 ms | 0 | 0 ms | 354 kB | 67 | 762 |

**phone (CPU 4x)**

| Page | LCP | FCP | CLS | Long-task time over 50 ms | JS transferred | Requests | DOM nodes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| landing | 184 ms | 184 ms | 0 | 202 ms | 293 kB | 49 | 1058 |
| programme | 1132 ms | 160 ms | 0 | 233 ms | 322 kB | 58 | 742 |
| create | 176 ms | 164 ms | 0 | 166 ms | 298 kB | 47 | 300 |
| checkout | 192 ms | 192 ms | 0.015 | 243 ms | 271 kB | 60 | 138 |
| integrate | 556 ms | 176 ms | 0 | 118 ms | 301 kB | 47 | 498 |
| evidence report | 1152 ms | 216 ms | 0 | 260 ms | 331 kB | 64 | 821 |
| integrity | 1056 ms | 164 ms | 0.079 | 145 ms | 323 kB | 57 | 598 |
| security | 512 ms | 152 ms | 0 | 164 ms | 305 kB | 60 | 384 |
| simulator | 208 ms | 172 ms | 0 | 126 ms | 304 kB | 47 | 341 |
| 50-wallet cohort | 1128 ms | 180 ms | 0 | 249 ms | 322 kB | 57 | 2377 |
| 228-invoice spam programme | 1076 ms | 148 ms | 0 | 230 ms | 322 kB | 58 | 754 |

**phone, slow network (CPU 4x, 1.6 Mbit/s, 150 ms)**

| Page | LCP | FCP | CLS | Long-task time over 50 ms | JS transferred | Requests | DOM nodes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| landing | 1064 ms | 1064 ms | 0.001 | 388 ms | 293 kB | 49 | 1061 |
| programme | 3844 ms | 1220 ms | 0 | 372 ms | 322 kB | 58 | 747 |
| create | 1036 ms | 1036 ms | 0.057 | 310 ms | 298 kB | 47 | 308 |
| evidence report | 3832 ms | 1232 ms | 0.002 | 306 ms | 331 kB | 64 | 824 |
| 50-wallet cohort | 4076 ms | 1260 ms | 0 | 413 ms | 322 kB | 57 | 2387 |

**Reading them.** The worst layout shift on any page and profile was 0.079; the slowest largest-contentful-paint on the throttled phone profile was 1152 ms and on the slow-network profile 4076 ms. Every figure is for a local server, so network distance is not included.

| Directive item | What was measured or checked |
| --- | --- |
| First-load JavaScript | The table above |
| Wallet library loading | The read path uses a lean client built from three actions; the signing-capable remainder of the wallet library (about 180 kB) is fetched only when a wallet connects (`docs/PERFORMANCE.md`) |
| Route transitions | React view transitions are on (`experimental.viewTransition`); they are not separately measured, and reduced motion removes them |
| Programme retrieval | A quiet programme costs 28 RPC calls to open and a programme with 228 invoices 47; only each wallet's first and activating invoices are read (4 reads for 228 invoices) and the merchant console lists the newest 25 (browser checks) |
| Large cohorts and invoice histories | The 50-wallet and the 228-invoice programmes are in the tables above; the ledger draws a bounded number of marks per wallet and says how many are not drawn |
| Concurrent RPC | JSON-RPC calls are batched; discovery reads six programmes at a time; the escrow cross-check asks at most three nodes, once a minute at most while a page is open |
| Mobile browser performance | The phone profile above (CPU 4×) |
| Layout stability | The CLS column; and 390 px layout checks with and without reduced motion |
| Slow network | The slow profile above, for the pages a visitor is likely to open first |
| Bounded queries | New features keep explicit bounds: discovery scans at most 200 programmes, a report reads each wallet's two qualifying invoices, the funding lookup is bounded to 20 payers three at a time. Partial data is never shown as complete (coverage panels) |

## 9. Accessibility (07.9)

**Automated.** axe-core (WCAG 2.0 and 2.1 A and AA plus best-practice rules) runs on 31 pages and states in the browser suite: the landing page, the programme with evidence open and with a QIE ID shown, checkout paid and ready to pay, the 404 page, the creation wizard (all six stages, with problems and with the consent panel), the dashboard's overview, cohort, policy and integrity, the simulator, the merchant console, the explorer, the Security page (with the live check, with two nodes, and with a deficit), the evidence report, the reports page and the developer page. **No finding of any impact remains on any of them.** (One moderate best-practice finding, *all page content should be contained by landmarks*, was reported on every page of a test network: the test-network banner sat outside any landmark. It is now a labelled region, and the suite checks that no finding of any impact is left.) The same scan on **real mainnet data** over 16 pages: 16 of 16 pages with no serious or critical finding and no console error (`scripts/verify-mainnet-a11y.js`).

**Inspected by test and by reading the code.** There are no modal dialogs in the application; the only overlays are tooltips and the disclosure rows.

| Directive item | What was checked |
| --- | --- |
| Keyboard navigation | The first Tab stop on every page is the skip link and it moves focus to the content; dashboard tabs follow the arrow, Home and End keys and only the selected tab is in the tab order; ledger rows open with Enter and Space and move with the arrow keys; the ticker's duplicate list is hidden from assistive technology and unreachable by Tab; the phone navigation strip reaches every section |
| Focus behaviour | A visible 2 px outline on every focusable element (`:focus-visible`), checked on a ledger row; the instrument's knobs have their own offset outline |
| Form labels and error association | Every control has a label (axe's `label` rule passes on every stage of the wizard); a wizard field's help or error is tied to its control with `aria-describedby` and invalid controls set `aria-invalid`; errors are written in words and say what to do |
| Dialog behaviour | None to check: the app has no modal dialogs |
| Screen-reader announcements | Results of checks, errors, an uncertain transaction and the escrow card use `status` or `alert` regions (31 uses); the knobs are sliders that speak their value and the instrument's answer is also spoken and says nothing is recorded on the chain. **No screen reader was used** |
| Contrast | axe's `color-contrast` rule passes on every scanned state; the measured token ratios are in `docs/archive/design/DESIGN_SYSTEM.md`; orange is used for graphics and large text only, and jade is always ringed so colour is never the only signal |
| Mobile touch targets | Every link and button on the checked routes is at least 40 px at 375 px; the phone navigation items are 40 px tall (browser checks) |
| Reduced motion | The stage shows the finished programme at once, the ticker does not move, the explainer is stepped by hand, nothing is animating after load and the ledger marks are not animated; layouts were re-checked with reduced motion at 390, 1024 and 1280 px |
| Financial data readability | Tabular numerals; amounts are grouped and exact with their unit; very large amounts do not overflow; every figure says what it counts and where it comes from |

**This is not a claim of WCAG compliance.** Automated scans find only part of what can be wrong, and no screen reader, switch device, zoom-only or real-phone testing was done.

## 10. Regression testing (07.10)

Run on 29 Nov 2026 on the commit named in section 12, from a clean compile.

| Suite | Result |
| --- | --- |
| Unit and integration tests, including the differential fuzz and every library and data-layer test (`npm test`) | **456 passing, 1 pending** (the pending one is the check against QIE's live name service, which runs only with `LIVE=1`) |
| Contract coverage by its own 46 tests (`hardhat coverage`) | `Footfall.sol`: **100% of statements, branches, functions and lines** |
| Mutation check (`scripts/mutation-check.mjs`, all 30 mutants, re-run in full) | Mutants: 30 (29 behaviour-changing, 1 equivalent). Killed by the unit suite: 29. Killed by the fuzz suite: 29. Killed by at least one: 29. Behaviour-changing mutants killed by at least one suite: 29 of 29. The one survivor is the documented equivalent mutant (a check subsumed by another). Verdicts identical to the committed report |
| Static analysis (Slither 0.11.6, solc 0.8.28) | 7 results, all informational or low: timestamp comparisons (by design), cyclomatic complexity, a naming convention; **no high or medium findings**; the same findings as the earlier run |
| Deployed bytecode against the source (`scripts/verify-bytecode.js`) | **5 of 5** |
| Typecheck (root and web), Solidity lint, production build with the mainnet configuration | clean |
| Browser suite (real Chromium, a seeded local chain, **two RPC nodes**, 31 axe scans) | **414 of 414** |
| Responsive layout (29 routes and states at 360, 390, 768, 1024, 1440 and 1920 px: no overflow, no console error, touch targets) | **318 of 318** |
| Mainnet, read-only: the evidence report against an independent read of programme #3 | **14 of 14** |
| Mainnet, read-only: the pages against an independent read of programme #1 | **16 of 16** |
| Mainnet, read-only: accessibility scan of 16 pages with real data | 16 of 16 pages clean |
| Dependency audit of what ships (`npm audit --omit=dev`) | **0 vulnerabilities** (the full audit lists 46 in the Hardhat toolchain, not shipped) |
| Secret scan (tracked files and all 31 commits) | nothing found |
| Deployment verification | on the preview deployment of this commit: section 12 |

**New tests added for P0 behaviour that had none, with what each pins.**

| Required area | Evidence |
| --- | --- |
| Programme discovery | `test/Discovery.test.ts` (29): status at the exact boundaries, what is claimable or refundable, paging that never exceeds the scan limit or repeats an id, search, the cache for live and settled programmes, all against a real contract. **Twelve deliberately injected bugs were all caught.** Browser block D1: the explorer lists every programme newest first with the status the chain's time gives; searches by id and by address (any letter case); status filters |
| Wallet role classification | `Discovery.test.ts` (`rolesOf` on real programmes); browser block D2: the funder, the builder, an enrolled merchant and an outsider each see exactly the programmes they are part of, with exactly their roles, and the role filters agree; no wallet asks for one |
| Guided creation, invalid roster, invalid milestones | `Wizard.test.ts` (26), `Cohort.test.ts` (25); browser: every refusal in words, CSV import, formula cells refused |
| Economic exposure; integrity; partial history | `Economics.test.ts` (14), `Integrity.test.ts` (27), `History.test.ts`; the exposure simulator and integrity browser blocks |
| QIE ID failures | `QieId.test.ts` (47); browser block Q5 (the name service is down) |
| Merchant onboarding, invoices, payment, duplicate payment, activation, claim, refund | `Footfall.test.ts` (46), `Lifecycle.test.ts` (11), the fuzz, the mutation check; browser merchant, checkout and claim blocks |
| Solvency monitoring | `Lifecycle.test.ts`, `Rpc.test.ts`, browser blocks P1, P4, P5, P6 (including an actual deficit made on the local chain) |
| Report export | `Report.test.ts` (24), `Example.test.ts` (8); browser blocks R1 to R7; the mainnet check |
| Wallet account and network changes | Browser: stale account, stale network, a network switch made in the wallet, switching account, disconnecting |
| Transaction failure | `Helper.test.ts` (21: 11 fail against the previous helper); browser: a declined signature, a declined approval, a creation that is sent and then loses track of itself, the wrong network |
| RPC failure | `Rpc.test.ts` (20); browser blocks P2 to P5; `NetCheck.test.ts` |
| Mobile navigation | Browser block D3 at 390 px: the strip lists all nine sections, each is 40 px tall, each opens a working page with a heading, no overflow and the current page marked; the public strip goes where it says |
| Adversarial conditions | Hostile and fee-on-transfer tokens, forged evidence files, formula-injection cells, 78-digit ids, a 50-wallet cohort and 228-invoice spam, contradicting nodes |

**Defects this phase's verification found and fixed.**

1. **The failover took a local test node's revert for an outage.** QIE's nodes report a revert as code 3 ("execution reverted"), which was handled, but a local node words it "Transaction reverted" under an internal-error code, so a programme that does not exist was reported as a connection failure and retried on the other node. Found by the first browser run; the classification now includes the wording, with a test for both spellings and for an internal error that is not a revert (which still goes to the next node).
2. **Test expectations that the new behaviour had made wrong:** the review stage's token wording, the declined-signature message, the lazily loaded tabs and a receipt-loss test that must now block both nodes. Each was corrected to assert the new, more precise behaviour.
3. **The test-network banner was outside any landmark**, giving one moderate best-practice finding on every page of a test network; it is now a labelled region.
4. **No test existed for programme discovery, wallet roles or the phone navigation**, three P0 features of Phase 03. They have them now (above).

## 11. Production readiness gate (07.11)

Run on 29 Nov 2026 against the commit named in section 12.

| Gate item | Status |
| --- | --- |
| The accepted implementation is on `main` | Yes in the local repository (the commit named in section 12). **`origin/main` still holds the earlier production commit `b436f11`**: pushing `main` is what deploys production and it waits for the owner (section 12) |
| The working tree is clean | Yes: `git status --short` prints nothing once this record is committed |
| The build succeeds | Yes: production build with the QIE Mainnet configuration (`web/.env.example`), typecheck and lint clean |
| No secrets are tracked | Yes: section 7 (file names, key patterns in the tree and in all commits) |
| The contract configuration is correct | `deployments/qie-1990.json` (chain 1990, `0x5f76accd3f22a8d94e5b34f00858646717c6a471`, token QUSDC `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`, deploy block 12,204,931) equals `web/.env.example`, and the build refuses a malformed or (on Vercel production) a missing value |
| Mainnet and test configurations are separated | The committed configuration is mainnet. Test runs set their own variables on the command line (`scripts/e2e-ui.sh`, `scripts/dev-seeded.sh`); local deployment files are git-ignored; the app says **"test network"** on any chain that is not 1990 (browser checks: landing and `/app`) |
| The Vercel project is identified | Project `footfall` (`prj_DlqoJGlFw8c38teM4X4AMqdEtYng`), team `team_pKfdrya4cjr2BRoIv6tDUQOz`, Git-connected to `Bibidee/footfall`, production branch `main`, canonical domain `the-footfall.vercel.app`; the latest production deployment is `dpl_H5DhAsrFDKWhFDTto5dAgLDmKgMd` (`b436f11`), `READY` |
| The production environment values are correct | The Vercel environment values were not read or decrypted: they are public `NEXT_PUBLIC_*` settings and this run did not need their contents. They are checked by their effect. The production deployment `b436f11` was verified against the chain on 28 Nov 2026 (`verify-live` 26 of 26, `verify-mainnet-ui` 16 of 16, and its 24 build files equal a clean build of the commit with `web/.env.example`), and the preview of this commit, which uses the same project environment, reads QIE Mainnet's contract (section 12). A Vercel production build also refuses a missing or malformed value (`web/next.config.mjs`) |
| Critical financial tests pass | Section 10 |
| No unresolved critical defect threatens funds | None found in the contract (section 2). The standing risk is the settlement token's administration (section 4), disclosed and unfixable by Footfall |
| A rollback point is documented | Section 14 |

## 12. Production deployment (07.12)

**Performed on 29 Nov 2026 after the owner's explicit instruction to merge and push `main`: `main` at `7ee0d50` was pushed (a fast-forward from `b436f11`) and Vercel deployed it to production as `dpl_8ePJxbxbBtpTizRbMW9sL49dmWUd`.** Verified on the production origin `https://the-footfall.vercel.app`: `scripts/verify-live.js` (headers on every route, the policy enforced by a real browser, caching, privacy, input handling) all pass on a re-run (the first run, during the rollout, had one transient caching failure); `verify-mainnet-ui.js` 16 of 16; `verify-mainnet-evidence.js` 14 of 14; `verify-mainnet-a11y.js` 16 of 16 pages; `verify-judge-path.js` 17 of 17. The previous deployment `dpl_H5Dh…KgMd` remains the rollback target. The text below is the request as it stood before the instruction.

| Item | State on 29 Nov 2026 |
| --- | --- |
| Production origin | `https://the-footfall.vercel.app`, project `footfall` (`prj_DlqoJGlFw8c38teM4X4AMqdEtYng`, team `team_pKfdrya4cjr2BRoIv6tDUQOz`), serving `dpl_H5DhAsrFDKWhFDTto5dAgLDmKgMd` from `b436f11`, `READY` |
| `origin/main` | `b436f11` |
| Local `main` (the reviewed release) | ahead of `origin/main` by this run's commits (`git log origin/main..main`); the implementation commit is `f8b0919`, followed by documentation commits that change no code; working tree clean |
| Development branch on GitHub | updated with each verified phase by fast-forward only |
| Preview deployment of the reviewed commit | `https://footfall-ocd3m66x3-bibidees-projects.vercel.app` (the implementation commit `f8b0919`) (public; Vercel Deployment Protection is off for this project) |

**Why it was not deployed.** The project's Git integration deploys production on every push to `main`, so pushing `main` *is* the production deployment. This run did not push `main`, and it used no other route to production (a manual deployment, a promotion, an API push or a merge). The directive's instruction for this case is to request confirmation once, with the exact commit and the target, and to carry on with unaffected work; everything else was completed.

**The request.** To deploy the reviewed build: push local `main` (its head; the message that accompanies this record names the exact commit) to `origin`. That builds and deploys it to the existing Vercel project `footfall` as production (`https://the-footfall.vercel.app`), creating no new project or domain. The command is `git push origin main` from this repository, and it can also be done by merging the development branch into `main` on GitHub.

**Immediately afterwards, verify the deployment itself, not only the build** (directive 07.12), with scripts that already exist:

* `node scripts/verify-live.js` against `https://the-footfall.vercel.app`: headers on every kind of route, the policy enforced by a real browser, assets, privacy, bad input, the hosts contacted;
* `node scripts/verify-mainnet-ui.js`, `scripts/verify-mainnet-evidence.js` and `scripts/verify-judge-path.js` (the landing page, the explorer, the dashboard, the merchant workspace, checkout, the creation wizard, the integrity page, the evidence report, the developer page and the Security page against the chain); `scripts/verify-mainnet-a11y.js` (sixteen pages, console errors, accessibility);
* by hand, from `docs/DEPLOYMENT.md`: the deployed contract address and network configuration on the Security page, a phone-width look, and the deployment's Git revision in the Vercel dashboard.

If anything fails, diagnose it; if a rollback is needed, section 14 restores the previous verified deployment and leaves the chain untouched.

**What was verified on the preview deployment of this commit** (a public deployment of the same build, with the same mainnet configuration, not the production origin; one location, 29 Nov 2026):

| Check | Result on the preview |
| --- | --- |
| Security headers on 13 routes (`curl`): `nosniff`, `X-Frame-Options: DENY`, HSTS, referrer policy, the Content-Security-Policy; the unknown route is a real 404 | all present on every route; `connect-src` is exactly the app, `rpc1`, `rpc5`, `rpc2`, the explorer and QIE's name lookup; `frame-ancestors 'none'`, `object-src 'none'`, `upgrade-insecure-requests` |
| The routes this phase and Phase 06 added (`/security`, `/program/3/report`, `/program/3/integrity`, `/programmes`, `/simulator`, `/app/reports`) | all answer 200 |
| Pages against the chain (`verify-mainnet-ui.js`) | 14 of 16: every content check passes |
| Evidence report against an independent read (`verify-mainnet-evidence.js`) | 13 of 14: every content check passes |
| Accessibility scan, 16 pages (`verify-mainnet-a11y.js`) | no axe finding on any page (the escrow card read holdings 0, obligations 0 at block 12,253,189, agreed by three nodes) |
| The judge walk (`verify-judge-path.js`) | 16 of 17: every content check passes |
| **The one deviation, on every script** | **Vercel's preview toolbar script (`vercel.live/_next-live/feedback/feedback.js`) is injected into preview deployments only, and the app's Content-Security-Policy blocks it, as designed.** That shows as a console error and as a contacted host. It does not exist on a production deployment, which is why the same scripts pass 16 of 16, 14 of 14 and 17 of 17 on a production-configured local build (section 10) |
| `scripts/verify-live.js` | **Not usable on a preview**: its in-page header probe is answered by the preview's own layer and reports a different policy, so the header evidence above is from `curl`. It is run against the production origin after the owner's deployment |

## 13. Mainnet acceptance (07.13)

**No transaction was sent in this phase, and none was needed to establish what this phase changed.** The contract is unchanged and was re-compared with the chain (`scripts/verify-bytecode.js`: **5 of 5**, the deployed runtime code is the compiled `contracts/Footfall.sol` of this repository outside the nine immutable slots, every slot holds the QUSDC address, and the compiler metadata hash is identical). All mainnet evidence is preserved: programme #1 (run by script), #2 and #3 (run through the web interface), 41 of 41 checks for #3, every transaction linked in `docs/MAINNET_E2E.md`. The three programmes are concluded and the contract's holdings and obligations were both zero at the last read in Phase 01 (re-read in section 3's card on the Security page).

**What was verified, and through which origin:**

| What | Through | Result |
| --- | --- | --- |
| The evidence report, its exports and the file checker against an independent read of programme #3 | a production build with the **mainnet configuration, served locally** (`scripts/verify-mainnet-evidence.js`) | **14 of 14** on 29 Nov 2026: the policy hash recomputed in the browser matched; the six money figures (deposited 50000, claimed 20000, refunded 30000, nothing else) and each wallet's record equalled the independent read; the five transaction links were the real `InvoicePaid` transactions; the exports passed the checker and agreed with the chain, and a copy with one term changed was refused; the browser contacted only the app, the three QIE nodes and the explorer's index |
| The pages against an independent read of programme #1 (the landing replay, the dashboard, the receipt) | the same locally served build (`scripts/verify-mainnet-ui.js`) | **16 of 16**: the landing replay, the tier states, the escrow figures, the recomputed policy hash, all 11 events and the 7 settlement transactions, the paid receipt. The script was out of date: it was written for the single-page dashboard, and its first run on this build failed 4 of 16 on selectors for content that Phase 03 had moved into tabs (none was a product defect); it now opens the tabs |
| An automated accessibility scan of 16 pages with real data (`scripts/verify-mainnet-a11y.js`) | the same build | **16 of 16 pages** with no serious or critical finding and no console error; the Security page read the escrow at block 12,249,826 as holdings 0, obligations 0, surplus 0, confirmed by three nodes |
| The three-minute walk in `JUDGE.md` (`scripts/verify-judge-path.js`) | the same build | **17 of 17**: every link and claim in the guide's walk holds on the real data (the first interval stop that changes the outcome of the landing page's knob is 2:25: *1 of 3 activated, what if, not on chain*; programme #3 reads 2 of 3, one tier claimed and one refunded; the report's hash says *match* and its six figures are exact; one payer behind all five payments; three nodes agree and the escrow is 0 against 0; the receipt links its real transaction) |
| Screenshots of every public page with real mainnet data | the same build | `docs/screens/mainnet/` |
| The deployed application: headers, the policy, the new routes and the pages against the chain | **the preview deployment of this commit** on Vercel (not the production origin) | the table in section 12: everything passes except a Vercel preview-only toolbar script that the policy blocks |
| The production origin itself | `https://the-footfall.vercel.app` serves the first Sequencer build (`b436f11`); it was **not** changed | the rollback target, last verified 28 Nov 2026 (26 of 26 and 16 of 16) |

**What was not done, and why.** The write paths of the current interface (the creation wizard, the merchant console, checkout, claim and refund) were exercised against the local chain with a stand-in wallet that forwards to unlocked test accounts (the browser suite, section 10). **They were not executed on mainnet through this build.** The last mainnet execution through the web interface (programme #3, 27 Nov 2026) used the interface before Phase 02. The directive makes any further mainnet transaction subject to the owner's explicit authorisation of the wallets, the maximum QUSDC and the maximum gas, which has not been given; and since no step of this phase changed how a transaction is built, simulated or sent (only the wording of an error), repeating the expense to re-prove the same path was judged unnecessary. **If the owner wants that proof for the final build**, a rehearsal needs: the six wallets of `docs/MAINNET_E2E.md` (or new ones), at most 0.1 QUSDC in total (the 0.05 deposit comes back to the builder and the funder, and the rest stays with the rehearsal wallets) and about 0.05 QIE of gas, and it would be labelled a rehearsal like the others.

## 14. Rollback

**The last verified production deployment is `dpl_H5DhAsrFDKWhFDTto5dAgLDmKgMd`** (built from `main` at `b436f11`, the first Sequencer build; Vercel lists it as a rollback candidate). It was verified on 28 Nov 2026 against an independent read of programme #1 (26 of 26 live checks and 16 of 16 page checks, `docs/DEPLOYMENT.md`).

* **If a deployment of the new build misbehaves:** in the Vercel dashboard open the project `footfall`, then *Deployments*, find `dpl_H5Dh…KgMd` and choose *Instant Rollback* (or *Promote to Production*). The domain `the-footfall.vercel.app` then serves the old build again within seconds. With the CLI: `vercel rollback https://footfall-756z3l54o-bibidees-projects.vercel.app` (the deployment's own URL).
* **In git:** do not rewrite history. If the new commits must be withdrawn from `main`, add a revert commit; `b436f11` stays reachable.
* **Nothing on chain is affected by a rollback.** The web application holds no state and no key; the contract, the three rehearsal programmes and every transaction are where they were. The evidence is the chain, not the deployment.
* After any rollback, re-run `node scripts/verify-live.js` (headers, assets, pages) and `BASE=https://the-footfall.vercel.app node scripts/verify-mainnet-ui.js` (pages against an independent read of programme #1).

## 15. Remaining limitations

* **The contract is not independently audited.** Section 2 is a second reading by the party that wrote it, with tests and tools. Keep deposits to a small pilot.
* **The settlement token's administration** (section 4): one externally owned account can give any address the power to burn escrowed tokens. Footfall can show a shortfall and cannot prevent one.
* **The nodes are not independent of each other**, the escrow figures lag the head by two blocks on purpose, and **finality was not tested** (`docs/KNOWN_LIMITS.md`).
* **`script-src 'unsafe-inline'`** stays in the Content-Security-Policy (Next.js inline bootstrap scripts; the alternative is rendering every page on demand). Scripts still come only from the app's own origin and `eval` is refused.
* **Not tested:** inside QIE Wallet, on real phones, with screen readers or other assistive technology. **WCAG compliance is not claimed**: automated scans find a fraction of problems.
* **The write paths of the final interface were run on the local chain, not on mainnet** (section 13).
* **The 46 advisories in the Hardhat toolchain** are not shipped and run only on trusted input; `npm audit --omit=dev` is clean.
* **The build is not deployed to production** (section 12). Checks of a deployment were made on the preview of this commit from one location.
