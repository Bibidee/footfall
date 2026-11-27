# Design critique and audit (Impeccable method)

⚠️ DEGRADED: single-context (this session did not spawn sub-agents, so Assessment A and B ran in one context. Assessment A was written before the detector output was read.)

Targets: the landing page (`/`) and the programme dashboard (`/program/2`), rendered at 1280, 768 and 375 and inspected in screenshots; then every other page for the audit. Questions to the user skipped: the direction was approved in advance and the user asked for findings to be fixed autonomously.

## Assessment A: design review

**Design specificity.** Specific. The composition (a ledger whose rows are wallets and whose horizontal axis is the programme window, with payments, the repeat interval and the earned-tier moment as marks), the four-mark alphabet, the torn-edge receipt and the rule that yellow means claimable money could not be moved to another product unchanged. Swap test: replace Big Shoulders with a default sans and the ledger with cards and it stops reading as Footfall.

**Heuristics (0-4)**
| # | Heuristic | Score | Note |
|---|---|---|---|
| 1 | Visibility of system status | 4 | Transaction states live on the control; "read from the chain N s ago" with refresh; skeletons sized like the content; a "now" line on the axis |
| 2 | Match with the real world | 3 | "Allowance" and "policy hash" remain; each is explained next to the control |
| 3 | User control and freedom | 3 | Consent step and two-step funding; on-chain actions cannot be undone; no disconnect control (the wallet owns it) |
| 4 | Consistency and standards | 4 | One mark alphabet, one radius, one button set |
| 5 | Error prevention | 4 | Simulation before send, payer eligibility and balance checks before the pay button, roster validation with line numbers |
| 6 | Recognition rather than recall | 3 | The policy sentence repeats where it matters; the merchant needs the programme ID from a link |
| 7 | Flexibility and efficiency | 3 | Presets, deep links to a wallet's receipts, arrow-key navigation |
| 8 | Aesthetic and minimalist design | 3 | Dense pages (programme) but every block is evidence |
| 9 | Error recovery | 3 | Refusals say what happened and what to do; RPC failure offers a retry |
| 10 | Help and documentation | 3 | Integrate page and inline helper text; no guided onboarding |
| | **Total** | **33/40** | Good |

**Cognitive load.** 1 of 8 checklist items fails: the programme page has more than four sections, but each is a ruled block read top to bottom and the focal element (the ledger) is unmistakable. Decision points: create (one primary action at a time, steps disabled until valid), checkout (one or two buttons), tiers (one valid action per tier).

**Emotional journey.** Funder: reassurance at the moment of risk (plain-language agreement, economic check, consent, "no money moves until step 2"). Merchant: a clear next step and what to expect. Customer: amount first, two honest steps, a receipt at the end. Reviewer: the proof is on the first screen.

**Strengths.** The ledger; the receipt; the honesty (a "proves / does not prove" section and a rehearsal label wherever a rehearsal appears).

**Priority issues found (before fixes)**
1. P1 Landing headline is oversized (38 vh) and pushes the live ledger below the fold. Fixed: smaller display size, two lines, supporting copy beside it, the ledger is the hero's visual and sits in the first 900 px.
2. P1 The programme page claims to be read from the chain but never says when. Fixed: "Read from the chain N s ago" with a refresh control.
3. P1 Logged-out visitors saw a dead grey Claim button, losing the one hi-vis moment. Fixed: the button stays hi-vis and says "Connect a wallet to claim".
4. P2 Ledger header labels collided (start/end vs first/last tick; tier label vs axis). Fixed: edge labels, tick filtering, tier labels aligned to the line, merged when two tiers are close.
5. P2 Warnings used hi-vis, diluting the "earned money" signal. Fixed: notes are bordered paper; hi-vis is reserved.
6. P2 The merchant console's "Confirmed" button stayed forever. Fixed: it resets after 2.6 s so the next invoice can be made.
7. P2 Approval steps used wallet jargon. Fixed: "Step 1 lets the contract take the deposit and nothing else. No money moves until step 2."

**Persona red flags.** First-time funder (non-crypto): approval jargon (fixed by explanatory copy). Merchant on a phone: needs the programme link from the funder (mitigated: link copy on the create success state). Customer on an old phone: checkout is light, sticky pay bar in thumb reach, safe-area padding. Hackathon judge with three minutes: live mainnet programme and its transactions on the first screen.

## Assessment B: detector and browser evidence

`impeccable detect` was run on the rendered pages (`/`, `/program/2`, `/create`, `/program/2/merchant`, `/pay/2/8`, `/integrate`) with Chromium.
- Landing: **1 finding** `oversized-h1` (110 px, 42 characters, 38 vh). Fixed (see above); re-run clean.
- Advisory `repeating-stripes-gradient` on pages that show the locked escrow hatch and the repeat-interval ticks. **Accepted**: both are data encodings (locked funds; a measured time gap), not decoration. Documented here rather than suppressed.
- All other pages: 0 anti-patterns. The detector does not judge layout, so this is not a clean bill of health; layout was checked in screenshots and browser tests.

## Audit (technical)
| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | 3 | axe-core: 0 violations on 7 scanned states; keyboard, focus, contrast and reduced motion verified. No real screen-reader pass |
| 2 | Performance | 3 | Desktop: LCP 72-332 ms, CLS 0-0.015, long tasks under 15 ms. Phone profile (CPU 4x): LCP 1.2-1.3 s on data pages, long tasks 300-460 ms; about 340 kB JS including prefetches (viem and the helper load on every page) |
| 3 | Theming | 3 | Full token system, components bound to tokens; no dark theme by design; two hard-coded hex values in assets (favicon, select arrow) |
| 4 | Responsive | 3 | No overflow at 375/768/1280; controls at least 40 px at 375; not tested on real hardware (sticky hover, tap delay, safe areas, keyboard) |
| 5 | Implementation integrity | 4 | One component per pattern, tokens everywhere, detector clean after the fix |
| | **Total** | **16/20** | Good: address performance and real-device testing next |

Rating band 14-17: address the weak dimensions. Recommended next: code-split the viem helper off the static pages, run a screen reader and a real phone, add a dark theme only if a use scene needs one.

## Web Interface Guidelines review (Vercel) and fixes
Rules checked against `web/app`, `web/components`, `web/lib`. Findings and fixes:
- Forms: inputs lacked `name` and `autocomplete` (added); no `autocapitalize`/`autocorrect` on addresses (added); unsaved-changes warning on the create form (added `beforeunload` guard); placeholders end with an ellipsis and show an example (done).
- Typography: amounts and units could wrap apart ("20 / mUSDC"): now joined with a no-break space; numbers formatted with `Intl.NumberFormat` (fixed to `en-US` so money never changes meaning between readers and server and client text match); `translate="no"` on the brand, addresses and code.
- Touch and layout: `touch-action: manipulation`, intentional tap highlight, `viewport-fit=cover` with safe-area padding, `scroll-padding-bottom` so the sticky pay bar never covers a focused control.
- Performance: `rel=preconnect` to the RPC origin, fonts preloaded with `font-display: swap`, long lists use `content-visibility` only when they exceed 40 rows.
- Navigation and state: a wallet's receipts are deep-linkable (`#wallet-0x…`).
- Copy: headings and buttons keep sentence case instead of Title Case (a deliberate choice for the product voice, which the frontend-design and Impeccable guidance favour); error messages now carry the next step.
- Anti-patterns: none found (no `transition: all`, no `user-scalable=no`, no `div onClick`, every icon-only button has a label).

## Taste Skill copy lint
`copy-lint.mjs` was run on the rendered DOM of the landing, programme, create, integrate and checkout pages: 0 FAIL on all five. Programme shows two WARN (a "stat strip" and many short sentences) which are the dashboard's data labels and figures, not marketing copy; accepted.

## Rounds
| Round | Evidence | Findings fixed |
|---|---|---|
| 1 | Screenshots of every page at 3 widths | Header label collisions; broken count-roll baseline; garbled policy sentence; dead logged-out Claim button; hi-vis used for warnings; hero composition |
| 2 | Re-render of landing, programme, merchant | Programme header composition; merchant dead space; tooltip stacking |
| 3 | Real-data pass (mainnet programme) | Activity list rendering blank rows from `content-visibility`; evidence screenshot mid-transition |
| 4 | Detector, guidelines, motion review | Oversized headline; guideline fixes; choreography; composite-only marching bar |
| 5 | State screenshots (wallet prompt, confirming, paid, QR) | Merchant "Confirmed" button never reset; tooltip structure |
