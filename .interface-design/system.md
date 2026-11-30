# Interface system: Footfall ("The Sequencer")

Saved decisions so later work holds the line. Source of truth for tokens: `web/app/globals.css`. Rationale: `docs/archive/design/DESIGN_SYSTEM.md`, `DESIGN.md`.

## Direction and feel
A small light instrument on a white page: a step sequencer. The product's idea (a merchant paid twice, a set time apart) is drawn as tracks, steps, lit pads and a cable for the repeat interval; the contract's verdict is a display. Plain-spoken around it. Light only (read outdoors on a phone). Chosen by the user from six sketches (28 Nov 2026) after two earlier directions were rejected (a heavy blueprint, a generic punch card).

## Domain, colour world, signature, rejected defaults
- Domain: sequencer, step, pad, track, playhead, knob, LED, display, chassis, interval, escrow, activation, cohort, window, claim, refund.
- Colour world: a white page, warm grey hardware, an orange LED, a jade LED, a yellow meter, a dark LCD.
- Signature (five places it appears): the pad tracks with the LED alphabet; the dashed cable for the repeat interval; the orange playhead sweeping the replay; the two knobs that ask "what if"; the tier displays that light when money is earned.
- Rejected defaults: cream page + serif + wax seal (another submission's look); dark mode + acid accent; rounded card grid with pill badges and glow; big-number hero tiles; eyebrow labels; punch-card loyalty metaphor; blueprint grid; full-bleed colour bands; unmodified shadcn.

## Depth, spacing, density
- Depth: four physical levels (chassis, raised pad, well, display) plus a flat plate. Nothing else has a shadow. No blur, no glow except an LED's own.
- Radius: 28px chassis, 18px plate, 12px field and display, 8-9px pad, 4px swatch; full circles for knobs, buttons, LEDs, pills.
- Spacing: 4px base. Control height 44px touch / 40px fine pointer. Section gaps 80-112px; tight groups 8-16px.
- Density: moderate. Ledger rows about 56px (desktop) / two-line (phone). Reading measure 62-68ch.

## Hierarchy
- Levers: size, weight and colour together. Four text levels: ink (primary), mid (secondary), edge/rule (structure), disabled (sunk + mid). The silkscreen (tracked capitals) is for the instrument only.
- One focal element per view: the instrument (landing), the ledger (programme), the amount (checkout), the agreement sentence (create).
- Scale (about 1.25): 12 / 14 / 16 / 18 for text; Big Shoulders 24 / 30 / 36 / 48 / 60 for headings; display clamp(3.25rem, 7.2vw, 6.75rem).

## Colour rules
- Orange LED only for what is happening or can be turned (never a state, never small text on a light surface: use led-ink). Hi-vis only for money the builder has earned (paid or claimable). Jade only for an activated wallet. Alarm only for faults.
- State is a shape plus a word. Never colour alone: the activated LED is ringed.
- Text and background colours never transition (a mid-transition colour fails contrast for a moment).

## Key component patterns (values)
- Button: pill, 44px (touch) / 40px h, px 20, 2px border, 14px / 600; press sinks 1px and scales .97 in 120ms ease-out. Large: 54px, px 24, 16px.
- Input: 44px / 40px h, px 14, sunk fill with inset shadow, edge border, white fill + ink border on focus; 16px text on touch.
- Instrument (landing): chassis p 32px (md), display top right (18.5rem), two knobs (64px), tracks (label column 7rem on md+, above the pads on phones), 10 to 16 steps (about half an interval each), pad 56px (44px on phones), transport buttons 54px, two tier displays (min 6.25rem high).
- Ledger row: grid [12.5rem | pad strip | 11.5rem] on md+, two-line on phones; row hit area is the whole row; chevron 16px; pad 40px (36px on phones).
- Marks: enrolled 14px well with a 1.5px edge ring; payment 14px pad + ink ring + orange LED; activated the same with a ringed jade LED; extra 8px grey dot.
- Receipt: white slip on the chassis, px 16, display 24px title, mono 13px fields, torn edge by mask (12px notch).
- Tooltip: small LCD, soft-white 12px mono, origin-aware 140ms; subsequent tooltips instant.

## Motion rules
- Ease-out cubic-bezier(.23,1,.32,1) for entering and interactive; ease-in-out (.77,0,.175,1) for movement on screen; the spring (.3,1.6,.5,1) for a pad or LED landing. Never ease-in.
- Press 120ms; fast 160ms; base 220ms; the lit-pad spring 360-420ms; the meter fill 700ms; the playhead's pace comes from the recorded gaps (quiet stretches fast-forwarded).
- One authored entrance (the instrument rises once on load; the ledger's lights pop on a decelerating cascade, 270ms bound). Keyboard-triggered actions do not animate. Reduced motion shows the finished state and removes movement.
- Everything that loops or replays can be stopped: Skip, Pause.

## Checks run on this system
Swap test (swap the display face and the instrument for a card grid: the product no longer reads as itself), squint test (hierarchy holds, nothing harsh), signature test (five places above), token test (concrete, chassis, ink, led, go, hivis, lcd describe this product).
