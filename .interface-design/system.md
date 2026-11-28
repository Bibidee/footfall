# Interface system: Footfall ("The Tally")

Saved decisions so later work holds the line. Source of truth for tokens: `web/app/globals.css`. Rationale: `docs/design/DESIGN_SYSTEM.md`, `DESIGN.md`.

## Direction and feel
A counting register and a thermal receipt: exact, plain, a little industrial. Light only (read outdoors on a phone). The product's idea (a merchant paid twice, a set time apart) is drawn as a time-axis ledger; everything else is quiet.

## Domain, colour world, signature, rejected defaults
- Domain: tally, ledger, receipt, interval, turnstile counter, escrow, activation, cohort, window, claim, refund.
- Colour world: a white page, receipt paper, tally ink, transit-signage yellow, signal green, stamp-pad blue.
- Signature (five places it appears): the ledger rows with the four-mark alphabet; the dashed repeat-interval bar; the tier line and hi-vis band on the axis; the torn-edge receipt; the dashed bar that marches on a pending transaction.
- Rejected defaults: cream page + serif + terracotta; dark mode + acid accent; rounded card grid with pill badges and glow; big-number hero tiles; eyebrow labels; unmodified shadcn.

## Depth, spacing, density
- Depth: borders only. Tonal steps white page < paper, sunk for inset controls. No shadows, no blur, no gradients.
- Radius: one value, 2px.
- Spacing: 4px base. Control height 44px touch / 40px fine pointer. Section gaps 56-112px; tight groups 8-16px.
- Density: moderate. Rows 52px (desktop) / two-line (phone). Reading measure 62-68ch.

## Hierarchy
- Levers: size, weight and colour together. Four text levels: ink (primary), mid (secondary), edge/rule (structure), disabled (sunk + mid).
- One focal element per view: the ledger (programme, landing), the amount (checkout), the agreement sentence (create).
- Scale (about 1.25): 12 / 14 / 16 / 18 for text; Big Shoulders 24 / 30 / 36 / 48 for headings; display clamp(3rem, 7.2vw, 5.75rem).

## Colour rules
- Hi-vis only for money the builder has earned (paid or claimable). Go green only for an activated wallet. Stamp blue only for evidence on the chain. Alarm only for faults.
- State is a mark plus a word. Never colour alone.

## Key component patterns (values)
- Button: 44px (touch) / 40px h, px 16, 2px radius, 1px border, 14px / 600; press scale .97 in 120ms ease-out.
- Input: 44px / 40px h, px 12, sunk fill, edge border, paper fill + ink border on focus; 16px text on touch.
- Ledger row: grid [12.5rem | axis | 11.5rem] on md+, two-line on phones; row hit area is the whole row; chevron 16px.
- Marks: enrolled 14px hollow (1.5px border); payment 14px filled; activated 14px filled + 1.5px ring at 3px offset; extra 8px mid.
- Receipt: paper, px 16, display 24px title, mono 13px fields, torn edge by mask (12px notch).
- Tooltip: paper, 1px ink border, 12px mono, origin-aware 140ms; subsequent tooltips instant.

## Motion rules
- Ease-out cubic-bezier(.23,1,.32,1) for entering and interactive; ease-in-out (.77,0,.175,1) for movement on screen. Never ease-in.
- Press 120ms; fast 160ms; base 220ms; nothing else over 300ms (the counter roll is 280ms).
- One authored entrance (the ledger: marks stamp in on a decelerating cascade, 270ms bound). Keyboard-triggered actions do not animate. Reduced motion removes movement and keeps state changes.

## Checks run on this system
Swap test (swap the display face and the ledger for a card grid: the product no longer reads as itself), squint test (hierarchy holds, nothing harsh), signature test (five places above), token test (concrete, paper, ink, hivis, stamp, alarm describe this product).
