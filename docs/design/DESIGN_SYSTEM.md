# Footfall design system: The Tally

For maintainers. The tokens live in `web/app/globals.css`; this file explains them and how to extend the system without breaking it. Agent-readable summaries: `DESIGN.md`, `PRODUCT.md`, `.interface-design/system.md`.

## 1. Principles

1. **The product's idea is the layout.** A merchant paid twice, a set time apart, is drawn as marks on a time axis. Do not replace the ledger with a card grid.
2. **Evidence before summary.** Every number links to a receipt or a transaction.
3. **The ledger is the memorable element, and the landing page turns it up.** The stage (the ledger replaying a programme) and the money strip are drawn at poster scale; the type around them is condensed display over a plain text face.
4. **Every colour has one job.** Yellow (hi-vis) = money the builder has earned. Green = a wallet that has activated. Blue = evidence on the chain. Red = a fault. Yellow, green and blue may own whole bands; none is decoration.
5. **Truth in labels.** "Activated wallets", never "users". Rehearsals are labelled as rehearsals.

## 2. Tokens

### Colour (CSS variables, `:root`, bound in `@theme inline`)
| Token | Value | Use | Contrast |
|---|---|---|---|
| `--concrete` | #ffffff | page (white since the landing redesign; the token kept its name) | ink 18.4:1 |
| `--paper` | #f4f3ee | raised evidence: ledger, receipts, forms | ink 16.5:1 |
| `--sunk` | #e9e8e2 | inset: inputs, open evidence | ink 14.9:1 |
| `--ink` | #121515 | text and marks | |
| `--mid` | #565955 | secondary text | 7.1:1 on the page, 6.4:1 on paper |
| `--rule` | #bfc1ba | soft dividers | decorative |
| `--edge` | #7d8077 | control borders | 3.2:1 on paper |
| `--hivis` | #f2c200 | money earned, paid or claimable; fill only | ink on it 10.9:1 |
| `--go` | #0a7d3a | a wallet that has activated (the activated mark keeps its ring) | 5.2:1 on the page, 4.7:1 on paper, 3.1:1 on hi-vis |
| `--stamp` | #1b3fd0 | evidence on the chain: links, the proof band | 7.9:1 on the page, 7.1:1 with paper text on it |
| `--alarm` | #b42a17 | faults | 6.4:1 on the page |

shadcn semantic aliases (`--background`, `--foreground`, `--card`, `--primary`, `--muted-foreground`, `--destructive`, `--border`, `--input`, `--ring`...) point at these. Components are bound to tokens, never to raw hex. There is no dark theme: `color-scheme: light` is deliberate (see `DESIGN.md`).

Never put `--hivis` on text or use it for a warning. Never use a colour as the only carrier of state.

### Typography
| Role | Face | Size | Notes |
|---|---|---|---|
| Display | Big Shoulders Display 800 | clamp(3rem, 7.2vw, 5.75rem), line-height .92 | one per page; `.display` |
| Heading | Big Shoulders Display 700 | 24 / 30 / 36 / 48px, line-height .95 | `.heading` |
| Body | IBM Plex Sans 400 | 16px / 1.5 | measure 62-68ch; `text-wrap: pretty` |
| Label | IBM Plex Sans 500 | 14px | sentence case |
| Data | IBM Plex Mono 400 | 13px | addresses, hashes, receipts, code only |

Fonts are self-hosted from `web/app/fonts` (OFL, copied from `@fontsource`), loaded with `next/font/local` and preloaded. Numbers use `.tnum` (tabular figures).

### Spacing, layout, grid
4px base (Tailwind's default `--spacing`). Container `max-w-[80rem]`, side padding 16 (phone) / 24 (640+) / 40 (1024+), safe-area aware. Desktop pages use a 12-column grid via CSS grid with explicit tracks (hero `1fr + 21rem`, create `1fr + 25rem`, ledger `12.5rem | axis | 11.5rem`). Controls: 44px touch, 40px fine pointer.

### Breakpoints
`sm` 640, `md` 768, `lg` 1024, `xl` 1280. Designed and tested at 375, 768 and 1280.

### Radius, borders, elevation
One radius (2px). `--radius-*` and `--shadow-*` are reset in `@theme`, so shadow utilities do not exist. Depth is tonal (the white page < paper; sunk inset) plus 1px rules: ink for structure, `rule` for dividers, `edge` for controls.

### Motion tokens
| Token | Value |
|---|---|
| `--ease-out` | cubic-bezier(.23, 1, .32, 1) (enter, interactive) |
| `--ease-in-out` | cubic-bezier(.77, 0, .175, 1) (on-screen movement) |
| `--ease-drawer` | cubic-bezier(.32, .72, 0, 1) (reserved) |
| `--dur-press` / `--dur-fast` / `--dur-base` / `--dur-slow` | 120 / 160 / 220 / 320 ms |

Rules: never `ease-in` on UI; never `transition: all`; animate transform and opacity (the disclosure's grid-row transition is the one deliberate layout animation); keyboard-triggered actions do not animate; reduced motion removes movement and keeps state changes. Details and the Before/After review table: `MOTION_REVIEW.md`.

## 3. Iconography and marks
Utility icons are `lucide-react` (ArrowRight, ArrowUpRight, Check, ChevronDown, Copy, RefreshCw), 16px, stroke 1.5-2, always `aria-hidden` next to a text label (or `aria-label` when alone). Status is never an icon: it is one of four **marks** (`components/brand/Mark.tsx`): hollow square = enrolled, filled = payment recorded, ringed = activated, small = payment that does not count. The logo (`LogoMark`) is payment, interval, payment-that-activates.

## 4. Components
| Component | File | States |
|---|---|---|
| Button | `ui/button.tsx` | default, hover (hover-capable only), active (.97), focus-visible, disabled; variants default / hivis / outline / quiet / ghost / alarm / link |
| Input, Textarea, Select (native, themed) | `ui/input.tsx`, `ui/textarea.tsx`, `.select` | default, focus, `aria-invalid`, disabled |
| Label, Checkbox | `ui/label.tsx`, `ui/checkbox.tsx` | whole-row hit area; checked, invalid, disabled |
| Tooltip | `ui/tooltip.tsx` | origin-aware; subsequent tooltips instant |
| Disclosure | `ui/disclosure.tsx` | open/closed, instant (keyboard), reduced motion |
| Skeleton, ErrorPanel, Note, Badge | `ui/skeleton.tsx`, `ui/states.tsx`, `ui/badge.tsx` | loading, error, notice |
| Ledger, Receipt, CountRoll | `ledger/*` | loading skeleton, empty, per-row open |
| TxButton | `tx/TxButton.tsx` | idle, wallet, pending, confirmed, error |
| Escrow, Tiers, EconomicCheck, PolicySentence, FixedPolicy, Activity, ReadStamp | `programme/*` | |
| Shell, WalletControl | `shell/Shell.tsx` | disconnected, connected, wrong network |

shadcn/ui: `button`, `input`, `textarea`, `label`, `checkbox`, `tooltip`, `skeleton` were taken from the shadcn registry (v4, Radix) and re-skinned: one radius, borders only, 44px controls, tabular numbers, a hi-vis variant, press feedback and origin-aware motion. `components.json` is present. The CLI cannot reach `ui.shadcn.com` from the build sandbox, so new components are copied from the registry source in the shadcn repository.

## 5. Navigation
Top bar: wordmark, three links (Overview, Create programme, Integrate) with a 2px underline for the current page, and the wallet control. On phones the links wrap to a second row (no hamburger: three items fit). A skip link is the first tab stop. Programme pages link to the merchant console and back; deep links: `/program/N`, `/program/N/merchant`, `/pay/N/M`, `/program/N#wallet-0x…` (opens that wallet's receipts).

## 6. Accessibility standard
WCAG 2.1 AA. Verified: axe-core clean on every scanned state; keyboard flow (skip link, arrow keys between ledger rows, Enter/Space to open); 2px focus outline; reduced-motion path; 44px touch targets at 375px; no horizontal overflow at 375/768/1280; live regions for transaction status; labels and `aria-describedby` on every field; no colour-only state. See `TEST_REPORT.md`.

## 7. Extending the system
1. Need a colour? You almost certainly do not. If a state needs distinguishing, add a mark or a word first.
2. Need a component? Check shadcn's registry source, copy it, then strip it to the tokens above (one radius, no shadows).
3. New motion? Answer the questions in `MOTION_REVIEW.md` first; if the user will see it many times a day, do not animate.
4. Add the component to the table in section 4 and record measurements in `.interface-design/system.md`.
