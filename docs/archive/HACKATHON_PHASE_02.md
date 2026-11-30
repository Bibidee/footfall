# Phase 02: product structure, design system and responsive verification

> **Historical record (phase 02).** This document records what was true when the phase was completed and is kept as written, so statements about the repository, the deployment or test counts may be out of date. The current state, including the deployed revision, rollback target and test results, is in [`RELEASE.md`](../RELEASE.md); the six final-release corrections are in [`HACKATHON_FINAL_REMEDIATION.md`](HACKATHON_FINAL_REMEDIATION.md).

Recorded on 28 Nov 2026. The owner chose the **Sequencer** interface (an instrument: step pads, LCD displays, knobs; white page; LED orange, jade and hi-vis yellow) and said it is not to change. The directive's forest-and-lime palette and its guidance to avoid condensed headings were therefore **not applied**: they were overridden by that decision, and `DESIGN.md` remains the design system. Everything else in the phase was done within it.

## 1. Structure

Three route groups, one layout each, URLs unchanged (`web/app/(marketing)`, `web/app/(app)`, `web/app/(checkout)`):

| Shell | For | Contents |
| --- | --- | --- |
| Marketing | the landing page, 404 and error pages | brand, four working links (Product, How it works, Explore programmes, Developers), wallet pill, footer with the contract, source repository and QIE documentation |
| Application | everything an operator does | a sidebar on desktop and a scrollable strip on phones, with seven items that all lead to working pages: Overview, My programmes, Explore programmes, Create programme, Merchant workspace, Developer integration, Security; a wallet card (wallet, account, network, status) and one place where wallet problems are reported |
| Checkout | the customer | brand, wallet and the invoice, nothing else: no application navigation |

Every shell keeps the hydration fix from the earlier investigation: a Suspense boundary around the providers in `web/app/layout.tsx` and another immediately after each shell's header around the main content and footer. The browser suite asserts both in the served HTML (check A5g).

## 2. The landing page

Navigation, hero (the live instrument reading the mainnet rehearsal, with two knobs that ask "what if" of its recorded payments), a ticker of recorded events, the proof band, **the problem** ("wallet counts are cheap"), **the mechanism in five beats** (Define, Commit, Observe, Unlock, Recover: scroll-driven on a wide screen, a stepper on a phone or with reduced motion), **the live programme** with facts and evidence transactions read from the chain, **five participants** (funder, builder, merchant, customer, reviewer: each with what they do and where to start), the bounds of what Footfall claims, a final call to action and the footer. Rehearsal data is labelled as a rehearsal and not as traction.

## 3. States

Each state is a designed component, not an error string. Where each lives, and what proves it:

| State | Where | Proof |
| --- | --- | --- |
| Wallet not connected | wallet pill and card, wizard stage 1 and 6, merchant, checkout | e2e |
| No wallet installed | one banner in every shell, dismissible | e2e (A5f) |
| Wrong network | pill turns into a switch control; wizard, merchant and checkout say so and keep actions disabled; declining the switch does not open a second prompt | e2e (A5b, A5c, W5) |
| Empty lists | explorer, my programmes, merchant hub, cohort editor, invoices | e2e, screenshots |
| Loading | skeletons shaped like the content they replace | screenshots |
| Invalid input | per-field messages in words, tied to the contract's own rules | e2e (wizard W1), `test/Wizard.test.ts` |
| Approval, confirmation, pending, rejected, reverted | one `TxButton`: waiting for the wallet, confirming (with the explorer link), confirmed, "Nothing was sent" (refused or would revert), "failed on-chain" (mined and reverted, with the transaction) | e2e (W3) |
| **Sent but not confirmed** | the transaction was broadcast and the page lost track: disabled, explorer link, "Check again", and an explicit "it did not go through: let me send it again" | e2e (W4) |
| RPC unavailable | "Read the chain again", with the statement that this says nothing about the chain | e2e |
| Partial history | the activity list and the analytics say how many payments are known; figures that need them are "at least" | e2e, `test/Analytics.test.ts` |
| Expired / not yet open | checkout, merchant workspace, next-action text | e2e |
| Tier unmet, earned, claimed, refunded | the tier plates, the milestones table, the scoreboard's next action | e2e |
| No such programme / invoice / link | named, with the way out, and no pointless retry | e2e (A5d, A5e) |

## 4. Design verification

Screenshots are produced by `scripts/responsive-check.js` (and, for the creation flow, `scripts/e2e-ui.js`); see section 6.

## 5. Accessibility, motion and layout rules kept

White page; text and background colours are never transitioned (axe measures contrast mid-transition); orange is used for graphics and large text only, small text uses the darker ink variant; jade is always ringed so colour is never the only signal; focus is always visible; controls are 40 px on a phone; reduced motion removes the replay, the ticker and the scroll-driven explainer in favour of stepping by hand.

## 6. Results

Run on 28 Nov 2026 against a local chain seeded by `scripts/seed-ui.ts` (the contract is the deployed one's code; the QIE services are stand-ins, labelled in the tests), Chromium through Playwright.

| Check | Result |
|---|---|
| Browser suite (`scripts/e2e-ui.js`, Phases 02 to 04 blocks: landing, shell and navigation, states, wizard, dashboard, integrity, simulator, merchant, checkout, scale, motion, keyboard, axe, network hosts, console) | **249 of 249** passed |
| Responsive check (`scripts/responsive-check.js`): 25 routes and states plus 5 wizard stages, at 360, 390, 768, 1024, 1440 and 1920 px: no horizontal overflow, no console errors | **258 of 258** passed; 138 screenshots written to a scratch folder |
| Touch targets | every link and button on the checked routes is at least 40 px at 375 px |
| Web typecheck, Solidity lint, production build | clean (`npm run web:build`, Next.js 15.5.29; first-load JavaScript per route is in the table below) |
| Unit and integration tests for Phases 02 to 04 (16 files) | 320 passing, 1 pending (the pending one is the test against QIE's live name service, which runs only with `LIVE=1`) |

**What the verification found and fixed.** (1) At 1024 px the programme explorer's eight-column table was 12 px wider than the page. A laptop at that width leaves 976 px, which eight columns do not fit, so the table now starts at 1280 px, the cards are shown two across below that, the table scrolls inside its own box instead of widening the page, and a cohort of up to 14 pads wraps instead of running on. (2) With a wallet connected, `/create` was 17 px too wide because the funder's address could not break. (3) Footer and breadcrumb links were under 40 px high; they now meet it. (4) A dead footer link to a page that did not exist was removed.

**Not covered here**: real phones, screen readers, and QIE Wallet inside its own browser. These are listed again in `docs/KNOWN_LIMITS.md`.

### First-load JavaScript per route (production build, 28 Nov 2026)

| Route | First load | Route | First load |
|---|---|---|---|
| `/` landing | 203 kB | `/program/[id]` dashboard | 251 kB |
| `/app` workspace | 192 kB | `/program/[id]/integrity` | 229 kB |
| `/app/merchant` | 184 kB | `/program/[id]/merchant` | 224 kB |
| `/app/programmes` | 188 kB | `/pay/[programId]/[invoiceId]` | 191 kB |
| `/programmes` explorer | 189 kB | `/security` | 185 kB |
| `/create` wizard | 219 kB | `/simulator` | 148 kB |
| `/integrate` | 132 kB | shared by all | 115 kB |

The dashboard is the heaviest route (251 kB, up from 215 kB before the tabs, analytics and integrity engine); lazy-loading its tabs is a Phase 07 task, together with the performance review.
