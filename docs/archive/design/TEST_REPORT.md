# Test report (Phase 2: interface)

> **This file is a dated log of the interface's test runs, oldest first. Its tallies were true on the day each section was written and are not the current ones.** The current numbers, with the command that produced each, are in `docs/archive/HACKATHON_FINAL_REPORT.md` (sections C to E) and `docs/archive/HACKATHON_PHASE_07.md` section 10.

Everything below was run in a real Chromium (Playwright) against the code at the commit that contains this file. Nothing is simulated except the wallet: the browser tests inject a thin EIP-1193 wallet that forwards JSON-RPC to the unlocked accounts of a local Hardhat node, so every transaction goes through the real helper and the real contract. No private keys are involved.

## Summary

| Suite | Result |
|---|---|
| Contract tests, lint, typecheck, production web build (`npm run verify`) | 43 passing, 0 lint errors, build compiled |
| Browser suite on a seeded local chain (`./scripts/e2e-ui.sh`) | **65/65 checks passed** |
| Read-only UI verification against QIE mainnet (`scripts/verify-mainnet-ui.js`) | **16/16 checks passed** |
| axe-core (WCAG 2.0/2.1 A and AA, best practice) on 7 states | 0 violations of any impact |
| Browser console | 0 errors or page exceptions across all flows |
| Network hosts contacted in the local suite | localhost:3000, 127.0.0.1:8545 |

## Browser suite checks

| # | Check | Result |
|---|---|---|
| 1 | landing: featured programme ledger rendered from the chain (3 rows) | pass |
| 2 | landing: rehearsal is labelled and not presented as traction | pass |
| 3 | landing: summary states tier 1 claimed and tier 2 refunded | pass |
| 4 | landing: no horizontal overflow at 1280 | pass |
| 5 | axe landing: no serious or critical violations | pass |
| 6 | programme: headline reads Activated 2 of 5 enrolled wallets | pass |
| 7 | programme: five ledger rows | pass |
| 8 | programme: tier 1 Earned and tier 2 Locked | pass |
| 9 | programme: escrow shows 5 earned and 20 locked | pass |
| 10 | programme: logged-out claim button invites a wallet instead of a dead control | pass |
| 11 | programme: policy hash shown | pass |
| 12 | evidence: expanding an activated wallet shows both qualifying receipts with transaction links | pass |
| 13 | axe programme (evidence open): no serious or critical violations | pass |
| 14 | tooltip: hovering a mark names the payment, amount, time and payer | pass |
| 15 | programme 99: states that it does not exist | pass |
| 16 | checkout: unknown invoice explains that nothing was paid | pass |
| 17 | checkout: an already paid invoice shows Paid, payer and the settlement transaction | pass |
| 18 | axe checkout (paid): no serious or critical violations | pass |
| 19 | 404: designed not-found page | pass |
| 20 | axe 404: no serious or critical violations | pass |
| 21 | worst case: 50-wallet roster renders 50 rows | pass |
| 22 | worst case: very large amounts are grouped and exact | pass |
| 23 | worst case: no horizontal overflow at 1280 | pass |
| 24 | worst case: no horizontal overflow at 375 | pass |
| 25 | claim: transaction confirmed with an explorer link | pass |
| 26 | claim: builder received exactly 5 mUSDC | pass |
| 27 | claim: tier 1 now shows Claimed and money is paid to builder | pass |
| 28 | merchant: non-enrolled wallet is warned and sees no invoice form | pass |
| 29 | merchant: amount below the minimum is explained and blocked | pass |
| 30 | merchant: shareable link created | pass |
| 31 | merchant: QR code rendered | pass |
| 32 | merchant: invoice listed as awaiting payment | pass |
| 33 | axe merchant console: no serious or critical violations | pass |
| 34 | checkout: pay is disabled until the allowance step is done | pass |
| 35 | axe checkout (ready to pay): no serious or critical violations | pass |
| 36 | checkout: paid; receipt shows the transaction link | pass |
| 37 | checkout: merchant received exactly the invoice amount | pass |
| 38 | checkout: an enrolled merchant is told it cannot pay, and the pay control is disabled | pass |
| 39 | checkout: insufficient balance is explained before anything is sent | pass |
| 40 | checkout: logged out, the single action is Connect wallet to pay | pass |
| 41 | rejection: the interface says nothing was sent and gives the wallet's reason | pass |
| 42 | rejection: the control is usable again (no automatic retry happened) | pass |
| 43 | wrong network: a switch control replaces the payment controls | pass |
| 44 | create: rehearsal preset is labelled as a rehearsal | pass |
| 45 | create: invalid and duplicate roster lines are named by line number | pass |
| 46 | create: funding controls stay disabled while the form has problems | pass |
| 47 | create: the economic check is shown for each tier | pass |
| 48 | axe create programme: no serious or critical violations | pass |
| 49 | create: programme created and funded through the UI | pass |
| 50 | create: the new programme's dashboard reads Activated 0 of 3 | pass |
| 51 | keyboard: the first Tab stop is the skip link | pass |
| 52 | keyboard: the skip link moves to the main content | pass |
| 53 | focus: a focused ledger row shows a 2px outline | pass |
| 54 | keyboard: ArrowDown moves focus to the next ledger row | pass |
| 55 | keyboard: Enter opens the receipts | pass |
| 56 | keyboard: Space opens another row and closes the first | pass |
| 57 | reduced motion: no animation is running after load | pass |
| 58 | reduced motion: ledger marks are not animated | pass |
| 59 | motion: with motion allowed, the ledger marks do stamp in | pass |
| 60 | motion: route changes run through the native View Transition API | pass |
| 61 | responsive 375px: no horizontal overflow and all controls are at least 40px | pass |
| 62 | responsive 768px: no horizontal overflow | pass |
| 63 | responsive 1280px: no horizontal overflow | pass |
| 64 | network: only the app and the QIE RPC were contacted (no CDN, analytics or font hosts) | pass |
| 65 | console: no errors or page exceptions across all flows | pass |

Coverage notes: flows run through the real helper (create programme with approve then create, claim, create invoice with QR, allow then pay, wallet rejection, wrong network); states covered are loading, empty, error, success, disabled, pending; layouts at 375, 768 and 1280; keyboard (skip link, arrow keys, Enter and Space); focus outline; reduced motion; worst-case data (a 50-wallet roster with 8-digit amounts).

## Mainnet UI verification

The app was built with the mainnet configuration (chain 1990, the deployed contract, programme #1) and loaded in Chromium through the sandbox proxy. The expected values were read independently from the chain with viem (not through the UI's code path) and compared with what the page shows.

Chain says: {"activated": 2, "roster": 3, "claimed": "0.2", "refunded": "0.3", "t1": 2, "t2": 3, "hash": "0x56fbb55017bd8a0e9039a84cc64074cabb35b666be67cc30f888d59116d8a2e9"}, 16 events.

| # | Check | Result |
|---|---|---|
| 1 | mainnet landing: heading names QIE Mainnet and programme #1 | pass |
| 2 | mainnet landing: summary matches the chain (tier 1 claimed 0.2 QUSDC, tier 2 refunded 0.3 QUSDC) | pass |
| 3 | mainnet landing: three enrolled wallets shown | pass |
| 4 | mainnet landing: rehearsal is labelled | pass |
| 5 | mainnet programme: headline equals the chain's activated count | pass |
| 6 | mainnet programme: tier states match the chain (Claimed, Refunded) | pass |
| 7 | mainnet programme: escrow shows the chain's claimed and refunded amounts | pass |
| 8 | mainnet programme: policy hash equals the chain's | pass |
| 9 | mainnet programme: activity lists every event the contract emitted | pass |
| 10 | mainnet programme: every settlement transaction is linked to the explorer | pass |
| 11 | mainnet programme: links point at the QIE explorer | pass |
| 12 | mainnet evidence: the first activated wallet shows both qualifying receipts | pass |
| 13 | mainnet checkout: paid invoice #1 links to the real payment transaction | pass |
| 14 | mainnet checkout: amount is 0.01 QUSDC | pass |
| 15 | mainnet: the browser contacted only the app and the QIE RPC | pass |
| 16 | mainnet: no console errors or page exceptions | pass |

The page links to the real settlement transactions (`https://mainnet.qie.digital/tx/…`). No wallet is connected for this check, so QIE Wallet signing (T5) is still untested.

## Performance (production build, local server)

Median of three loads per page. LCP/FCP/TBT proxy (long tasks above 50 ms)/CLS from `PerformanceObserver`; the phone profile applies 4x CPU throttling and a 375 px viewport (no network throttling, so network time is understated).

| Profile | Page | LCP (ms) | FCP (ms) | CLS | Long-task time (ms) | JS (kB, encoded) | Requests | DOM nodes |
|---|---|---|---|---|---|---|---|---|
| desktop | landing | 312 | 80 | 0.015 | 2 | 339 | 33 | 304 |
| desktop | programme | 332 | 76 | 0 | 7 | 344 | 35 | 483 |
| desktop | create | 132 | 132 | 0 | 14 | 339 | 29 | 188 |
| desktop | checkout | 80 | 80 | 0 | 3 | 344 | 35 | 107 |
| desktop | integrate | 72 | 72 | 0 | 0 | 339 | 28 | 150 |
| phone (CPU 4x) | landing | 1212 | 140 | 0.004 | 403 | 339 | 33 | 306 |
| phone (CPU 4x) | programme | 1264 | 164 | 0 | 461 | 344 | 35 | 483 |
| phone (CPU 4x) | create | 240 | 240 | 0 | 428 | 339 | 29 | 185 |
| phone (CPU 4x) | checkout | 144 | 144 | 0.029 | 296 | 344 | 35 | 109 |
| phone (CPU 4x) | integrate | 156 | 156 | 0 | 337 | 339 | 28 | 153 |

Findings: desktop is fast and stable. On the throttled phone profile the data pages reach LCP at about 1.2 s (they wait for a chain read) and long-task time is 300-460 ms, dominated by framework and viem hydration; the JS total includes route prefetches. Next First Load JS: landing 328 kB, programme 272 kB, merchant 271 kB, create 252 kB, integrate 132 kB. Recommended for the next phase: split the viem helper off pages that do not read the chain, and measure on a real mid-range phone.

## Accessibility findings

* axe-core: no violations on the landing page, programme (evidence open), paid and ready-to-pay checkout, merchant console, create programme and the 404 page.
* Keyboard: first Tab stop is the skip link; ArrowDown/ArrowUp move between ledger rows; Enter and Space open receipts (and only one row stays open); focus outline is 2 px solid.
* Contrast: all text pairs at least 4.5:1 (see `DESIGN_SYSTEM.md`); hi-vis is never used for text.
* Reduced motion: no animation is running after load; with motion allowed the ledger marks do animate.
* Touch: every button, input, select and nav link is at least 40 px at 375 px; no horizontal overflow at 375, 768 or 1280.
* Not tested: a real screen reader, real phone hardware (sticky hover, tap delay, safe areas, software keyboard), QIE Wallet's in-app browser.

## How to reproduce

```
npm run verify
./scripts/e2e-ui.sh                                  # browser suite (about 7 minutes)
./scripts/dev-seeded.sh prod && SEED=/tmp/seed-ui.json node scripts/perf-ui.js
SEED=/tmp/seed-ui.json OUT=docs/archive/design/screens node scripts/shots.js   # screenshots
# mainnet: build web/ with the NEXT_PUBLIC_* values from web/.env.example, serve it on :3001, then
OUT=/tmp/mainnet-ui node scripts/verify-mainnet-ui.js
```

## Phase 3 additions (27 Nov 2026)

The suite grew from 65 to 86 checks on the production build (84 in dev mode, which skips the two production-only security checks). New sections in `scripts/e2e-ui.js`:

* **A2b QIE ID (6):** viewing a programme looks up nobody; opening a wallet looks up that wallet only; the name appears beside the full address; a wallet with no name shows its address only; axe is clean with a name shown; the connected wallet's name replaces its short address in the header. Run against a stand-in for QIE's lookup service that the suite starts itself.
* **A3 Scale (8):** a programme with 200 unpaid invoices from one enrolled merchant and 26 payments to another: five rows; 32 activity events and none of the spam; a wallet with 24 extra payments draws a bounded number and says how many are not drawn; only 4 invoices read for 228 created (each activated wallet's first and activating payment); 46 RPC calls against 27 for a quiet programme; the spammer's console lists its newest 25 of 200 and reads 25 plus the 4 the ledger needs; axe on that console.
* **A4 Security (7, five in dev mode):** the header set; production policy has no eval and no wildcard; a fetch to another origin is refused **by the policy** (a `connect-src` violation is reported); eval and a foreign script are refused under the shipped policy string; the app cannot be framed.
* The existing network audit now allows the QIE ID stand-in and still fails on any other host. The existing claim check exposed a real UX defect (the receipt link disappeared as soon as the tier updated, which the old slower refresh had hidden); it is fixed and the check passes.

Other suites added: `test/History.test.ts` (18), `test/QieId.test.ts` (30 plus one live check), `test/Fuzz.test.ts` (30 seeds), and `scripts/mainnet-ui-e2e.js` (a full programme through the production interface on QIE mainnet, 40 of 40 checks on the first run and 41 of 41 checks on the final build). Details in `docs/AUDIT.md`, `docs/SECURITY.md`, `docs/PERFORMANCE.md` and `docs/MAINNET_E2E.md`.

Performance, same seed and machine, Phase 2 build against the final build (`docs/PERFORMANCE.md`): transferred JavaScript 339-344 kB -> 225-231 kB; phone-profile long-task time down 17-39% on every page; desktop LCP 364 -> 308 ms (landing) and 348 -> 300 ms (programme). Small text-only pages show 20-70 ms *higher* LCP on the throttled phone profile, which is within noise at 140-270 ms.


## Review additions (27 Nov 2026)

The browser suite grew from 86 to 105 checks on the production build (103 in dev mode), and to 126 (124) with the landing redesign below. Each new check pins a defect that was reproduced on the deployed site before it was fixed (`docs/archive/PROGRESS.md`, "Review of the shipped build"). The injected wallet shim now records the listeners the page registers and the calls it makes, can start already authorised, and can answer a network switch with a chosen error code.

* **A5 (18 checks):** a decimal in a tier threshold and a fractional interval are refused in words (they crashed the page); a wallet that was already authorised is reconnected without a prompt, the page listens for account and network changes, a network switch made in the wallet shows the switch control, switching account updates the page and disconnecting clears it; declining a network switch does not open an "add network" prompt while an unknown network is offered for adding; a mistyped payment link with a wallet connected says so, and so does an invoice id beyond uint64; a programme id beyond uint256 says it does not exist and a 78-digit id does not stretch a 390 px page, and the merchant console says the same and offers no pointless retry; with no wallet installed Connect says so, the message can be dismissed and the page's own Connect control reports the same way. The last check of the group is structural: the HTML must carry a Suspense boundary around the providers and another around the page content and footer, which is what stops React falling back to client rendering when script files arrive unevenly (`docs/KNOWN_LIMITS.md`); it fails on the build without them, and `scripts/hydration-stress.js` measures the failure itself.
* **B4 (1 check):** the checkout is paid with the device clock set five hours behind, and the receipt's "Paid at" still equals the block time read from the chain.
* `test/Ids.test.ts` (5): ids are accepted up to uint256 (programme) and uint64 (invoice), refused one past the maximum and for anything that is not plain ASCII digits, a huge string never reaches `BigInt`, and only an id too long for a heading is shortened.
* `scripts/verify-bytecode.js` and `scripts/verify-live.js` are read-only checks of the deployed contract and the deployed site (`docs/AUDIT.md`, `docs/DEPLOYMENT.md`).

## Landing redesign (28 Nov 2026)

21 more browser checks (group A6, in both the production and dev-mode runs), plus `test/Replay.test.ts` (8). Production-mode run: **126 of 126**; dev mode: **124 of 124**; `npm run verify`: 137 tests passing (1 pending live check), production build compiled.

* **Stage (6):** after the replay the rows show the chain's state (activated wallets equal the summary); the money strip says in words where the deposit went; Replay plays the programme again from the start and ends on the chain's state; Skip stops the animation at once and shows the finished programme; an activated wallet is drawn in the green signal and keeps its ring; the page itself is white.
* **Ticker (3):** it lists the programme's recorded events with their transactions and slides past; Pause stops it and the button says Play; the second copy of the list is hidden from assistive technology and cannot be tabbed to.
* **Landing sections (2):** the proof band links to the contract on the explorer; the four roles each have a band.
* **Explainer (2):** scrolling moves through Commit, Settle and Release, and at the end of the scroll the stage is at the chain's final state.
* **Reduced motion (3):** the stage shows the finished programme at once and offers no replay; the ticker does not move and the list scrolls by hand; the explainer is stepped by hand, not by the scroll.
* **Phone (2):** the explainer is a stepper and each step says what the programme did; no horizontal overflow (an earlier build overflowed by 37 px at 375 px because an annotation could not wrap; fixed and guarded).
* **Share (1):** the page names a 1200 x 630 PNG for link previews and a large-image card.
* **Programme page (2):** a score strip slides in when the header scrolls away and is hidden from assistive technology; the header and the escrow section both show the deposit divided up.

The mechanical design detector reported advisories only (documented colour and type steps), now covered by `DESIGN.md`. Performance (`scripts/perf-ui.js`, production build): landing LCP 364 ms, FCP 112 ms, layout shift 0.013 on desktop; 196 ms and 0 with the CPU slowed 4x; programme layout shift 0 on both.

*The landing redesign above was replaced the same day by the Sequencer below. Its checks still run, against the instrument instead of the stage.*

## The Sequencer (28 Nov 2026)

The whole interface was redrawn as the instrument chosen by the user (`DESIGN.md`, `docs/archive/design/DIRECTION.md`). Results on the final tree: **136 of 136** browser checks on the production build (`E2E_PROD=1`), **134 of 134** in dev mode, `npm run verify`: **160** tests passing (1 pending live check) and the production build compiled; the hydration stress test: **0 of 150** landing loads fell back to client rendering (script files delayed by up to 900 ms). Before the redesign: 137 tests, 126 (124) browser checks.

* **Unit tests (23 new).** `test/Sequencer.test.ts` (16): the grid is 10 to 16 steps and about half an interval wide; a moment falls on the pad it belongs to (start on the first, end on the last, never out of range); the chain's own roles are drawn when no other policy is asked about, and turning a knob back to the real value draws exactly the same lights; a shorter interval turns the payment that came too soon into the activating one; a longer one that a wallet just misses leaves it without; a higher minimum leaves out the smaller payments; the knob stops include the real value, the first interval each activating payment would just miss, and always stay sorted with the real value present. `test/WhatIf.test.ts` (7): the contract's activation rule replayed over recorded payments (exactly the interval counts, a second short does not).
* **Instrument (8 new browser checks).** The interval and minimum knobs are sliders that speak their value; before a knob is turned there is no what-if and nothing to reset; the longest interval is a what-if (the display says "what if" and "not on chain", and no wallet gains); the knob reports its position to assistive technology; the answer is also spoken and says nothing is recorded on the chain; Reset puts the real policy back; the highest minimum can leave nobody activated; Replay drops the what-if and plays the recorded history.
* **Colour and shape (2).** An activating payment is lit in the jade signal and keeps its ring, so colour is not the only cue; a first payment is lit in the orange signal.
* **Phone (1).** The instrument keeps its knobs and its display.
* **Changed.** The ledger's lights are found by `[data-led]` (hover tooltip; they pop on with motion allowed and do nothing with reduced motion); the tier state words are matched case-insensitively (they are printed in capitals).
* **Defects found while the redesign was built, all fixed; (1) and (2) are guarded by checks that already existed, (3) by none.** (1) axe reported two contrast failures on the landing page for a moment: a tier display transitioned its colours, and a mid-transition colour is too pale. Text and background colours no longer transition (the meter fill animates instead). (2) The worst-case programme overflowed a 375 px screen by 33 px because a very large amount in a tier display could not shrink; the figure now steps down in size and keeps every digit. (3) The programme page's activity list lost its three columns (a class name was cut by a template string), and the ledger's tier lines collapsed to the left edge (a wrapper without width); both found by looking at screenshots, not by a check.
* **Looked at, not asserted.** A phone's narrow money segment cut its label off ("Paid to bu"); it now keeps its figure and leaves the name and unit to the legend. The share image was redrawn and its headline no longer overlaps its caption.

Performance (`scripts/perf-ui.js`, production build, three runs): landing LCP 304-312 ms, FCP 112 ms, layout shift 0.01 on desktop; 184-252 ms and 0 with the CPU slowed 4x. First-load JavaScript: landing 200 kB, programme 224 kB. The programme page's LCP (564-616 ms desktop) is unchanged from the build before the Sequencer (580-588 ms, measured alternately on the same machine). Details: `docs/PERFORMANCE.md`.
