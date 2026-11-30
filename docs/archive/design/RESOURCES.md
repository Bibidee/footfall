# Design and engineering resources: what was used, and how

Phase 2 required nine resources. This file records, for each, what was read, how it was installed, how that was verified, what was applied and which decisions it changed, and what could not be done.

**Environment.** The sandbox allowlist blocks `github.com` pages, `impeccable.style` and `ui.shadcn.com`. Public repositories were read by shallow `git clone` (the session's git proxy serves public reads) into `/home/user/res`, outside the project. Skills were installed at user level (the user-level skills directory), never into this repository, with the `skills` CLI (vercel-labs, v1.9.1) or by copying folders from the clone. Telemetry was disabled (`DISABLE_TELEMETRY=1`, `DO_NOT_TRACK=1`, `impeccable telemetry off`). Third-party install code was read before running: taste-skill's `install.sh` (symlinks only; not run) and the impeccable launcher (downloads a checksummed engine; run with hooks not installed). Two Emil Kowalski skills (`review-animations`, `improve-animations`) are marked as reserved for explicit user invocation, so they were not run and their workflow was not replicated.

| # | Resource | Installed and verified |
|---|---|---|
| 1 | Anthropic `frontend-design` | `skills add` to the user-level skills directory; listed by the harness |
| 2 | Anthropic `webapp-testing` | `skills add`; `scripts/with_server.py --help` runs |
| 3 | UI UX Pro Max 2.15.0 | `ui-ux-pro-max-cli init --ai <assistant> --global`; `scripts/search.py` returns design-system, typography and UX results |
| 4 | Taste Skill 2.5.1 | `skills add --skill design-taste-frontend`; `scripts/copy-lint.mjs` runs on rendered pages |
| 5 | Impeccable 4.11.1 | CLI installer blocked (host not allowed); skill folder copied from the repo; launcher and `detect` run |
| 6 | Emil Kowalski skills | `skills add --skill '*'`: 19 skills; `emil-design-eng`, `choreograph`, `animation-performance`, `mobile-native` invoked |
| 7 | Interface Design | `skills add --skill interface-design`; invoked |
| 8 | Vercel agent-skills | `skills add` (web-design-guidelines); `react-best-practices`, `composition-patterns`, `react-view-transitions` copied from the repo; `web-design-guidelines` invoked |
| 9 | shadcn/ui | `skills add --skill shadcn`; components copied from the registry source in the shadcn repo; CLI blocked (`ui.shadcn.com`) |

## 1. Anthropic: frontend-design
- **Read:** `SKILL.md` in full.
- **Applied:** the two-pass method (a token plan, then a review against the brief, which produced the direction board and its list of rejected defaults); its list of generated-design tells (cream + serif + terracotta, dark + acid accent, SaaS card kit, template chrome) became the rejection list; "spend boldness in one place" (the ledger); no eyebrows, no all-caps labels, numbered markers only for real sequences (how a grant resolves; what happens next); the writing rules (buttons name their action, errors explain and say what to do).
- **Changed:** the landing page opens with the live mainnet ledger instead of a metric template; the copy of every refusal.

## 2. Anthropic: webapp-testing
- **Read:** `SKILL.md`, `scripts/with_server.py --help`, `examples/`.
- **Applied:** reconnaissance then action (screenshot and DOM first, then selectors), `networkidle` waits, headless Chromium, console and request capture. The suite is written in Node Playwright because the project is Node and the browser is preinstalled; `with_server.py` was not needed because `scripts/e2e-ui.sh` and `scripts/dev-seeded.sh` own the servers.
- **Changed:** `scripts/e2e-ui.js` (65 checks), `shots.js`, `shots-states.js`, `perf-ui.js`, `verify-mainnet-ui.js`.

## 3. UI UX Pro Max
- **Read:** README, `SKILL.md`, the data layout and CLI help.
- **Applied:** `search.py --design-system` for "fintech escrow ledger audit trail"; typography and UX queries. Its recommendation (navy + green "enterprise gateway", Fira) is the generic baseline and was **rejected as a direction**; it was used as a checklist: no emoji icons, visible focus, reduced motion, contrast 4.5:1, responsive checks, progress indicators for multi-step flows and confirmation messages (the two-step funding and "Recorded on-chain" status).
- **Limitation:** its pre-delivery list names 1024 and 1440 widths; the suite covers 375, 768 and 1280.

## 4. Taste Skill
- **Read:** README, `SKILL.md` house rules, section plans, `copy-lint.mjs` header.
- **Applied:** real product UI as the visual (the live ledger) instead of decoration; the hero enters once and the page deals one moment (the ledger); no caption under a visual (the ledger's instruction line sits above it); equal edges; quiet hover micro-interactions; no gradients, glow or effects. `copy-lint.mjs` was run on the rendered DOM of five pages: 0 FAIL.
- **Not applied, with reasons:** its page-build gate and checkers are tied to its own starter scaffold (`.taste-skill/build.json`), so they were not run; its photography and icon fetchers do not apply (no photographs; icons are lucide plus drawn marks); its 60-80 words per screen is followed on the landing page but not on data pages.
- **Conflict resolved:** Taste wants photographs on company pages; Footfall has none to show, so the live ledger is the visual.

## 5. Impeccable
- **Read:** README, `SKILL.md`, `critique.md`, `critique-rubric.md`, `audit.md`, `craft-floor.md`, `init.md`, `document.md`.
- **Applied:** `PRODUCT.md` and `DESIGN.md` (project root) in its formats; `detect` on six rendered pages (one real finding, fixed); the critique and audit in `CRITIQUE_AND_AUDIT.md` with the required degraded banner; the craft floor changed the design (no big-number hero tiles, no eyebrows, no unicode glyph icons, no one-sided border accents, no nested cards, monospace only for data).
- **Not done:** live mode and the automatic edit hook (not installed on purpose); sub-agent critique (degraded run, disclosed).
- **Blocker:** `impeccable install` cannot download its bundle (`impeccable.style` is not allowed); the skill was copied from the repository instead.

## 6. Emil Kowalski skills
- **Read:** README and `emil-design-eng`; invoked `emil-design-eng`, `choreograph`, `animation-performance`, `mobile-native`.
- **Applied:** the decision framework (should it animate: keyboard actions do not); custom ease-out and a 280-300 ms ceiling; press scale .97; origin-aware tooltip with instant subsequent hovers; transitions instead of keyframes for the interruptible disclosure; choreography (one entrance per container, decelerating non-uniform cascade, cause then effect); composite-only marching bar; touch rules (16 px inputs on coarse pointers, `touch-action`, no selection on controls, safe areas, `interactive-widget`). The full Before/After table is `MOTION_REVIEW.md`.
- **Not run (reserved for explicit user invocation):** `review-animations`, `improve-animations`. Not applicable: gestures and Expo skills (no drag or native app); `break-ui` was replaced by the stress programme (50 wallets, 12-digit amounts) in the test suite.

## 7. Interface Design
- **Read and invoked:** `SKILL.md`.
- **Applied:** the intent-first questions, domain exploration (domain, colour world, signature, rejected defaults), token names that evoke the world (`concrete`, `paper`, `ink`, `hivis`, `stamp`, `alarm`), borders-only depth, the swap, squint, signature and token tests, and the saved `.interface-design/system.md`.

## 8. Vercel agent-skills
- **Read:** README; `web-design-guidelines` (rules file pinned and checksummed), `react-view-transitions`, `react-best-practices` quick reference, `composition-patterns`.
- **Applied:** the Web Interface Guidelines review (fixes listed in `CRITIQUE_AND_AUDIT.md`); native view transitions on route change; React best practices: on-demand import of the QR encoder, parallel reads (`Promise.all`), a bounded log-scan, no per-frame state; composition: a `wallet: "none" | "wrong" | "ready"` prop instead of stacked booleans on the tier component.
- **Deviation:** the skill says `ViewTransition` needs no flag; the installed Next 15.5.29 needs `experimental.viewTransition` and `unstable_ViewTransition`. Verified in a browser.
- **Not applied:** `vercel-optimize` and the deploy skills (no deployment in Phase 2).

## 9. shadcn/ui
- **Read:** the `shadcn` skill and its rules, the registry sources, `components.json` conventions.
- **Applied:** button, input, textarea, label, checkbox, tooltip and skeleton were taken from the registry (v4, Radix, `cn()` helper, `class-variance-authority`) and rebuilt on the Tally tokens: one radius, borders only, 44 px controls, tabular numbers, a hi-vis variant. Tailwind was moved from v3 to v4 (shadcn's current target; `@theme` tokens). Rules followed: semantic tokens only, `cn()` for conditionals, `flex gap-*` rather than `space-y-*`, `size-*` for equal sides, no manual z-index on overlays. A Radix collapsible was replaced by a transition-based disclosure for interruptibility.
- **Blocker:** `npx shadcn` cannot reach `ui.shadcn.com` here, so `add` and `info` fail; sources were copied from the repository. `components.json` is in place so the CLI works wherever the registry is reachable.
