# Design and engineering resource utilisation (Phase 2)

Status legend: **Applied** = used so far in the direction work; **Planned** = will be applied during implementation
and re-verified before completion. Nothing below is claimed as applied to the UI until it is.

Environment note: the sandbox allowlist blocks `github.com` browsing and `impeccable.style`. Repositories were read
by shallow `git clone` (public git reads are served by the session proxy) and installed with the `skills` CLI
(vercel-labs, v1.9.1) or copied from the repository, always at user level (`~/.claude/skills`), never into this repo.
Telemetry was disabled (`DISABLE_TELEMETRY=1`, `DO_NOT_TRACK=1`, `impeccable telemetry off`). Third-party install
scripts were read before running: the taste-skill `install.sh` (symlink only; not run, the `skills` CLI was used
instead) and the impeccable launcher (downloads a checksummed engine binary; used with hooks NOT installed).

| # | Resource | Reviewed | Installed and verified | Applied so far | Planned use |
|---|---|---|---|---|---|
| 1 | Anthropic `frontend-design` | SKILL.md in full | `skills add` -> `~/.claude/skills/frontend-design`; listed by the harness | Two-pass method (token plan, then review against brief); the list of AI-default traits drove the rejection list on the direction board (cream+serif+terracotta, dark+acid-green, SaaS card kit, template chrome) | Restraint rule: spend boldness in one place (the ledger); copy rules (action-named buttons, errors that explain recovery) |
| 2 | Anthropic `webapp-testing` | SKILL.md, `scripts/with_server.py --help`, examples | `skills add`; `with_server.py --help` runs | Reconnaissance-then-action pattern already used by `scripts/e2e-ui.js` in Phase 2a | Playwright test harness for every page at 375/768/1280, console and network capture, screenshots |
| 3 | UI UX Pro Max | README, SKILL.md, CSV data layout, CLI help | `ui-ux-pro-max-cli@2.15.0 init --ai claude --global`; `search.py` runs | Ran `--design-system` and `--domain typography/ux` searches. Its suggestion (navy + green "enterprise gateway", Fira) is the generic baseline; it was used as a checklist and **rejected as a direction** | UX guideline queries for forms/feedback, pre-delivery checklist (focus, contrast, reduced motion, 375/768/1024/1440) |
| 4 | Taste Skill (`design-taste-frontend` 2.5.1) | README, SKILL.md house rules | `skills add`; listed by the harness | Rules on real product UI instead of decoration, one system, quiet micro-interactions | Its landing-page rules (one hero entrance plus one dealt moment) apply to `/` only. Its checker/gate needs Node 22 + Chromium (present). Conflict: it forbids captions under visuals and prefers photography; Footfall has no photography to show, so the live ledger is the visual (documented deviation) |
| 5 | Impeccable 4.11.1 | README, SKILL.md, `craft-floor.md`, command table | Skill copied from the repo (the CLI installer download from impeccable.style is blocked); launcher runs; `npx impeccable detect` runs; hooks not installed | `craft-floor.md` bans changed the direction: no eyebrows, no hero-metric template, no unicode glyphs as icons, no one-sided border accents, no nested cards, mono only for data | `critique`, `audit`, `polish`, `harden`, `typeset`, `layout` passes on rendered pages; `detect` against the running dev server |
| 6 | Emil Kowalski skills | README, `emil-design-eng` SKILL.md | `skills add --skill '*'` (19 skills installed) | Easing curves (`cubic-bezier(.23,1,.32,1)`), "never animate keyboard actions", frequency table decided what animates | `animate`, `choreograph` (ledger entrance), `review-animations`, `animation-performance`, `mobile-native`, `break-ui` (worst-case roster data) |
| 7 | Interface Design | README, SKILL.md | `skills add --skill interface-design` | Intent-first questions and "token names evoke a world": tokens named `concrete`, `paper`, `ink`, `hivis`, `stamp` | Writes `.interface-design/system.md` once the direction is approved; used for tokens/component consistency |
| 8 | Vercel agent-skills | README, `web-design-guidelines`, `react-view-transitions`, `react-best-practices` SKILL.md | `web-design-guidelines` via `skills add`; the other three copied from the repo | Chose native View Transitions (React 19.3.1 already installed) for route and evidence navigation | `web-design-guidelines` audit of every page; `react-best-practices` for bundle size (lazy QR code, parallel reads); `composition-patterns` for component APIs |
| 9 | shadcn/ui | skills/shadcn SKILL.md and rules index | `skills add --skill shadcn`; `npx shadcn@4.23.1` runs | Rules reviewed (composition, semantic tokens, forms) | Primitives only (Button, Input, Checkbox, Select, Tooltip, Collapsible, Sonner) re-skinned to the Tally tokens. Proposed change: Tailwind 3 -> 4 because the current shadcn CLI targets v4 |

## Blockers and limits
* `impeccable.style` is not on the sandbox allowlist, so `impeccable install` cannot download its bundle. Fallback used: copy from the repo (documented above). Live mode and hooks are not used.
* Live visual references (Linear, Stripe, Etherscan, etc.) cannot be browsed from here; the research below relies on documented knowledge of those products and on the skills' own datasets, and is labelled as such.
