# Footfall design system: The Sequencer

For maintainers. The tokens live in `web/app/globals.css`; this file explains them and how to extend the system without breaking it. Agent-readable summaries: `DESIGN.md`, `PRODUCT.md`, `.interface-design/system.md`. History of the direction (and the two that were rejected first): `DIRECTION.md`.

## 1. Principles

1. **The product's idea is the instrument.** A merchant paid twice, a set time apart, is drawn the way a step sequencer draws a pattern: wallets are tracks, the window is steps, a payment lights a pad, the repeat interval is a cable. Do not replace the tracks with a card grid.
2. **Evidence before summary.** Every number links to a receipt or a transaction.
3. **The instrument is also a question.** Two knobs re-run the recorded payments under another policy. Every what-if is labelled, says nothing is recorded, and says when some payments are not drawn.
4. **Every colour has one job.** Orange LED = what is happening or can be turned. Jade = a wallet that has activated. Yellow = money the builder has earned. Red = a fault. No colour owns a band; none is decoration.
5. **Depth is physical.** A lit pad stands proud, a knob sits on the panel, a display is sunk into the chassis. Nothing else has a shadow.
6. **Truth in labels.** "Activated wallets", never "users". Rehearsals are labelled as rehearsals.

## 2. Tokens

### Colour (CSS variables, `:root`, bound in `@theme inline`)
| Token | Value | Use | Contrast |
|---|---|---|---|
| `--concrete` | #ffffff | the page (the token kept its name) | ink 16.9:1 |
| `--paper` | #f4f2ec | plates: forms, receipts, notes, tier plates | ink 15.1:1 |
| `--sunk` | #e6e3da | recessed: pad wells, input fill | ink 13.2:1 |
| `--chassis-hi` / `--chassis-lo` | #f3f1eb / #e4e1d9 | the face of an instrument, top to bottom | ink 12.9:1 on the darker end |
| `--ink` | #1d1d1b | text and structure | |
| `--mid` | #57544c | secondary text | 5.8:1 or better on every surface above |
| `--rule` | #d3cfc4 | soft dividers | decorative |
| `--edge` | #7d7a71 | control boundaries | 3.2:1 or better on every surface above |
| `--led` | #ff5a1f | the live point: playhead, knob pointer, first payment, the headline's one word, link underlines | 3.1:1 on white (large text and graphics only), 5.6:1 on an LCD |
| `--led-ink` | #ad3409 | small orange text | 6.4:1 on white, 4.9:1 on the darkest chassis |
| `--go` / `--go-ink` | #0b8a5f / #087a52 | a wallet that has activated (the activated LED keeps its ring) / the text version | go-ink 5.4:1 on white |
| `--hivis` | #ffd23f | money earned, paid or claimable; fill only | ink on it 11.7:1 |
| `--alarm` | #b42a17 | faults | 6.4:1 on white |
| `--lcd` | #1b1a18 | a display | orange text 6.7:1, soft white 13.3:1, mute 7.1:1, jade 10.1:1 |

shadcn semantic aliases (`--background`, `--foreground`, `--card`, `--primary`, `--muted-foreground`, `--destructive`, `--border`, `--input`, `--ring`...) point at these. Components are bound to tokens, never to raw hex. There is no dark theme: `color-scheme: light` is deliberate (see `DESIGN.md`).

Never put `--hivis` on text or use it for a warning. Never set small text in `--led` on a light surface. Never use a colour as the only carrier of state.

### Typography
| Role | Face | Size | Notes |
|---|---|---|---|
| Display | Big Shoulders Display 800 | clamp(3.25rem, 7.2vw, 6.75rem), line-height .95 | one per page; `.display` |
| Heading | Big Shoulders Display 700 | 24 to 60px, line-height .95 | `.heading` |
| Body | IBM Plex Sans 400 | 16px / 1.5 | measure 62-68ch; `text-wrap: pretty` |
| Label | IBM Plex Sans 500 | 14px | sentence case |
| Silkscreen | IBM Plex Sans 600 | 11px, tracked .18em, capitals | what is printed on the instrument; `.silk` |
| Data | IBM Plex Mono 400/500 | 13px | addresses, hashes, receipts, code and every display |

Fonts are self-hosted from `web/app/fonts` (OFL, copied from `@fontsource`), loaded with `next/font/local` and preloaded. Numbers use `.tnum` (tabular figures).

### Spacing, layout, grid
4px base (Tailwind's default `--spacing`). Container `max-w-[80rem]`, side padding 16 (phone) / 24 (640+) / 40 (1024+), safe-area aware. The landing hero is a two-column grid (5fr text, 7fr instrument); the create page is `1fr + 25rem`; the ledger row is `12.5rem | track | 11.5rem`. Controls: 44px touch, 40px fine pointer.

### Breakpoints
`sm` 640, `md` 768, `lg` 1024, `xl` 1280. Designed and tested at 375, 390, 768, 1280 and 1440.

### Radius and depth
`--radius-xs/sm/md/lg/xl` = 4 / 8 / 12 / 18 / 28px, plus full circles. `--shadow-*` is reset in `@theme` and redefined as four named depths: `device` (a chassis), `raised` (a lit pad or a claim button), `well` (an input or a pad well), `lcd` (a display), and `plate` (paper with a hairline). The classes `.device`, `.plate`, `.well`, `.lcd`, `.silk`, `.led`, `.mark`, `.seq-pad`, `.seq-led`, `.seq-knob`, `.seq-btn`, `.seq-playhead` in `globals.css` are the instrument's parts.

### Motion tokens
| Token | Value |
|---|---|
| `--ease-out` | cubic-bezier(.23, 1, .32, 1) (enter, interactive) |
| `--ease-in-out` | cubic-bezier(.77, 0, .175, 1) (on-screen movement) |
| `--ease-spring` | cubic-bezier(.3, 1.6, .5, 1) (a pad or LED landing) |
| `--ease-drawer` | cubic-bezier(.32, .72, 0, 1) (reserved) |
| `--dur-press` / `--dur-fast` / `--dur-base` / `--dur-slow` | 120 / 160 / 220 / 320 ms |

Rules: never `ease-in` on UI; never `transition: all`; animate transform and opacity (the disclosure's grid-row transition is the one deliberate layout animation); text and background colours do not transition (a mid-transition colour is a contrast failure for a moment); keyboard-triggered actions do not animate; reduced motion removes movement and keeps state changes. Details and the Before/After review table: `MOTION_REVIEW.md`.

## 3. Iconography and marks
Utility icons are `lucide-react` (ArrowRight, ArrowUpRight, Check, ChevronDown, Copy, Pause, Play, RefreshCw, RotateCcw, SkipForward), 16 to 20px, stroke 1.5-2, always `aria-hidden` next to a text label (or `aria-label` when alone). Status is never an icon: it is one of four **marks** (`components/brand/Mark.tsx`, styles `.mark` in `globals.css`): an empty well = enrolled, a pad with an orange LED = payment recorded, a pad with a ringed jade LED = activated, a bare grey LED = payment that does not count. The logo (`LogoMark`) is four step pads: the first lit orange, the last lit jade.

## 4. Components
| Component | File | States |
|---|---|---|
| Button | `ui/button.tsx` | pill; default, hover (hover-capable only), active (sinks, .97), focus-visible, disabled; variants default / hivis / outline / quiet / ghost / alarm / link |
| Input, Textarea, Select (native, themed) | `ui/input.tsx`, `ui/textarea.tsx`, `.select` | a well; default, focus, `aria-invalid`, disabled |
| Label, Checkbox | `ui/label.tsx`, `ui/checkbox.tsx` | whole-row hit area; checked, invalid, disabled |
| Tooltip | `ui/tooltip.tsx` | a small display; origin-aware; subsequent tooltips instant |
| Disclosure | `ui/disclosure.tsx` | open/closed, instant (keyboard), reduced motion |
| Skeleton, ErrorPanel, Note, Badge, CodeBlock | `ui/skeleton.tsx`, `ui/states.tsx`, `ui/badge.tsx`, `ui/code-block.tsx` | loading, error, notice (plate with an orange LED), status (LED), code on a display |
| Sequencer, SequencerSkeleton, TierOutput | `sequencer/Sequencer.tsx` | the landing instrument and the tier display; replay step, what-if on or off, loading |
| PadStrip | `sequencer/PadStrip.tsx` | one wallet's track; shared by the instrument and the ledger |
| Knob, RoundButton | `sequencer/Knob.tsx`, `sequencer/RoundButton.tsx` | slider (keys, drag) or read-only dial; transport button, lit, disabled |
| Landing: HeroStage, ActivityTicker, Explainer, ProofBand, Bounds, RoleBoard | `landing/*` | loading, error, reduced motion |
| Ledger, Receipt, CountRoll | `ledger/*` | loading skeleton, empty, per-row open |
| TxButton | `tx/TxButton.tsx` | idle, wallet, pending, confirmed, error |
| MoneyStrip, ScoreStrip | `stage/MoneyStrip.tsx`, `programme/ScoreStrip.tsx` | the deposit in a well; the fixed score |
| Escrow, Tiers, EconomicCheck, PolicySentence, FixedPolicy, Activity, ReadStamp | `programme/*` | |
| Shell, WalletControl | `shell/Shell.tsx` | disconnected, connected, wrong network |
| Model (pure, tested) | `lib/replay.ts`, `lib/whatif.ts`, `lib/sequencer.ts` | `test/Replay.test.ts`, `test/WhatIf.test.ts`, `test/Sequencer.test.ts` |

shadcn/ui: `button`, `input`, `textarea`, `label`, `checkbox`, `tooltip`, `skeleton` were taken from the shadcn registry (v4, Radix) and re-skinned to the instrument: pills and wells, real depth, 44px controls, tabular numbers, a hi-vis variant, press feedback and origin-aware motion. `components.json` is present. The CLI cannot reach `ui.shadcn.com` from the build sandbox, so new components are copied from the registry source in the shadcn repository.

## 5. Navigation
Top bar: wordmark, three links (Overview, Create programme, Integrate) with a 3px orange underline for the current page, and the wallet control. On phones the links wrap to a second row (no hamburger: three items fit). A skip link is the first tab stop. Programme pages link to the merchant console and back; deep links: `/program/N`, `/program/N/merchant`, `/pay/N/M`, `/program/N#wallet-0x…` (opens that wallet's receipts).

## 6. Accessibility standard
WCAG 2.1 AA. Verified: axe-core clean on every scanned state; keyboard flow (skip link, arrow keys between ledger rows, Enter/Space to open; the knobs are sliders with Arrow, Home and End); 2px focus outline; reduced-motion path; 44px touch targets at 375px; no horizontal overflow at 375/768/1280; live regions for transaction status and for a what-if answer; labels and `aria-describedby` on every field; no colour-only state (the activated LED is ringed, an enrolled wallet is an empty well, every row says what it is). See `TEST_REPORT.md`.

## 7. Extending the system
1. Need a colour? You almost certainly do not. If a state needs distinguishing, add a shape or a word first.
2. Need a component? Check shadcn's registry source, copy it, then bind it to the tokens above (a well for a field, a pill for a button, a plate for a panel).
3. New motion? Answer the questions in `MOTION_REVIEW.md` first; if the user will see it many times a day, do not animate. Give every loop a pause and every replay a skip.
4. Drawing a payment anywhere? Use `PadStrip` and the `Mark` alphabet so it looks the same everywhere.
5. Add the component to the table in section 4 and record measurements in `.interface-design/system.md`.
