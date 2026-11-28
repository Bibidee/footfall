---
name: Footfall
description: The Tally. A ledger that shows a merchant being paid twice, a set time apart, and the money that follows.
colors:
  concrete: "#ffffff"
  paper: "#f4f3ee"
  sunk: "#e9e8e2"
  ink: "#121515"
  mid: "#565955"
  rule: "#bfc1ba"
  edge: "#7d8077"
  hivis: "#f2c200"
  go: "#0a7d3a"
  stamp: "#1b3fd0"
  alarm: "#b42a17"
typography:
  display:
    fontFamily: "Big Shoulders Display, Arial Narrow, sans-serif"
    fontSize: "clamp(3rem, 7.2vw, 5.75rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.01em"
  heading:
    fontFamily: "Big Shoulders Display, Arial Narrow, sans-serif"
    fontSize: "1.875rem to 3rem"
    fontWeight: 700
    lineHeight: 0.95
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
  data:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
rounded:
  sm: "2px"
spacing:
  unit: "4px"
  control: "44px"
components:
  button-default:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    height: "44px"
  button-hivis:
    backgroundColor: "{colors.hivis}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "44px"
  input:
    backgroundColor: "{colors.sunk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "44px"
---

# Design System: Footfall

## Overview

**Creative North Star: "The Tally"**

Footfall's claim is that a merchant paid twice, a set time apart, is the unit of success. The interface is built around that gap. Every enrolled wallet is a row on one shared time axis with its payments as marks and the repeat interval as a dashed bar between them; the money (tiers, escrow) is drawn on the same axis the evidence is. The ledger replaces the card grid and is the one memorable element. Everything around it is quiet and industrial: a counting register and a thermal receipt, not fintech gloss and not crypto neon.

The system is light only (it is read outdoors, on phones): a white page, borders only (no shadows exist) and one radius (2px). Colour is a full palette in which every hue has one job: ink carries the marks, green is a wallet that has activated, hi-vis is money the builder has earned, and blue is evidence on the chain. Yellow, green and blue may own whole bands (the money strip, the proof band, the role board); none of them is decoration.

**Key Characteristics:**
- Time-axis ledger as the signature; rows and marks, not cards.
- The stage: the featured programme drawn at any step of its recorded life by one pure function. The landing hero plays it over time, the explainer scrubs it with the scroll, and both end on the contract's own figures.
- The money strip: the deposit as a bar that starts hatched and turns into yellow (paid to the builder) and dashed (refunded to the funder).
- A four-mark alphabet (hollow, filled, ringed, small) that is also the legend, the status icon and the progress meter.
- Condensed display numerals (Big Shoulders) at poster scale against a humanist text face (Plex Sans) and a mono face reserved for data.
- Motion explains, and can always be stopped: the replay has Skip, the ticker has Pause, scroll reveals are CSS only, and with reduced motion everything shows its finished state.
- Torn-edge receipts as the evidence object.
- Motion only where it explains: stamp-in marks, a counter that rolls, state on the button itself.

## Colors

A white page, off-white paper slabs and near-black ink, with three signals that each do one job.

### Neutral
- **White** (#ffffff, token `concrete`): the page. It was a cool grey until the landing redesign; the token kept its name.
- **Paper** (#f4f3ee): raised surfaces that hold evidence: ledger, receipts, forms, the docket.
- **Sunk** (#e9e8e2): inset surfaces that receive input and the open evidence panel.
- **Ink** (#121515): text and every mark. 13.7:1 on concrete, 16.5:1 on paper.
- **Mid** (#565955): secondary text. 5.3:1 on concrete, 6.4:1 on paper.
- **Rule** (#bfc1ba): soft dividers. **Edge** (#7d8077): control boundaries, at least 3:1 against paper.

### Signal
- **Hi-vis** (#f2c200): money the builder has earned, paid or still claimable, and nothing else: the tier flag, the paid and earned segments of the money strip, the earned-money wash on a ledger track, the Claim button, the builder band. Never text, never a warning.
- **Go** (#0a7d3a): a wallet that has activated. The activated mark is green and always keeps its ring; the merchant band is green. 4.7:1 on paper, 3.1:1 on hi-vis (the ring carries it there).
- **Stamp blue** (#1b3fd0): evidence on the chain: links to the explorer, the proof band, the reviewer band. 7.1:1 with paper text on it.
- **Alarm** (#b42a17): faults only (a refused action, an invalid field). 4.8:1 on concrete.

### Named Rules
**The Earned Yellow Rule.** Hi-vis appears only where the builder has earned money, paid or claimable. If it is on screen, money was earned.
**The One Job Rule.** Each hue means one thing everywhere: ink structure and payments, green activation, yellow earned money, blue evidence, red faults. A colour is never added for variety.
**The No Colour Alone Rule.** State is always a mark and a word; colour only reinforces it.

## Typography

**Display Font:** Big Shoulders Display (700, 800), fallback Arial Narrow.
**Body Font:** IBM Plex Sans (400, 500, 600).
**Data Font:** IBM Plex Mono (400, 500), used only for addresses, hashes, receipts and code.

**Character:** transit-board numerals over a plain, legible text face. The display face carries headlines and amounts; it never sets body copy.

### Hierarchy
- **Display** (800, clamp(3.25rem, 6.9vw, 7rem) on the landing page, clamp(3rem, 9vw, 7rem) on a programme, 0.92): the one sentence a page opens with. One per page.
- **Heading** (700, 1.875 to 3rem, 0.95): section titles and amounts.
- **Body** (400, 1rem, 1.5): measure 62 to 68ch.
- **Label** (500, 0.875rem): field labels, sentence case, never tracked capitals.
- **Data** (400, 0.8125rem, tabular): addresses and hashes.

### Named Rules
**The Sentence Case Rule.** No all-caps labels, no eyebrows above headings.
**The Tabular Rule.** Every amount and count uses tabular figures.

## Layout

A 12-column desktop grid inside an 80rem container (16 / 24 / 40px side padding at 375 / 640 / 1024). Pages are left-aligned, asymmetric, and ruled: sections are separated by 1px lines. The landing page adds 2px ink frames for slabs (the stage, proves and does not prove) and full-width colour bands (the proof band, the four role bands). Spacing is a 4px base; sections sit 56 to 112px apart, tight groups 8 to 16px. Controls are 44px high on touch and 40px on fine pointers. Breakpoints: 640, 768, 1024, 1280. Verified at 375, 768 and 1280.

## Elevation & Depth

Borders only. Depth is three tonal steps (the white page < paper slabs, sunk inset) plus 1px rules; there are no shadows and no blur. Ink rules mark structure that matters (the ledger frame, the page header); soft rules separate rows; edge-coloured borders mark controls. Receipts are the only object with a physical edge: a torn bottom made with a mask.

## Shapes

One radius: 2px, on everything. Status is drawn with squares (hollow, filled, ringed, small), never pills or dots. The logo is the idea: a payment, the interval, a payment that activates.

## Components

- **Button**: 44px, 2px radius, 1px border. Variants: default (ink), hivis (claim only), outline, quiet, ghost, alarm, link. Press scales to .97; hover only where hover exists; disabled is sunk with mid text.
- **Input / Textarea / Select**: sunk fill, edge border, paper fill and ink border on focus; 16px text on touch.
- **Ledger**: bordered paper frame, axis header, one row per wallet (a button), legend. Marks sit on the axis by time; the dashed bar is the repeat interval; dashed vertical lines mark the moment a tier was earned; the hi-vis band is claimable money.
- **Receipt**: paper slip, display title, mono fields, torn edge, explorer link.
- **Stage**: a 2px ink frame holding the ledger rows (large marks, the interval bar, the tier line, a note on the gap between the two payments), the tier flags above them and the money strip below. Decorative for assistive technology; the page gives the same facts as text.
- **Money strip**: the deposit divided into paid to the builder, earned and unclaimed (both yellow), locked (soft hatch) and refunded (dashed). Amounts are printed on the large strip; the small one sits above a legend with amounts.
- **Score strip**: the activated count and the money, fixed to the top once a programme's header has scrolled away; hidden from assistive technology.
- **Activity ticker**: the featured programme's recorded events, newest first, each with its transaction; marks match the rest of the interface; pausable, stops on hover and focus, and is a hand-scrolled list with reduced motion.
- **Explainer**: the four beats of a grant told with the stage, scrubbed by the scroll on a wide screen and stepped by hand on a phone or with reduced motion.
- **Proof band / role board**: full-width colour bands. Blue says what can be checked on the chain; the four roles take the colour of what they do (funder ink, merchant green, builder yellow, reviewer blue).
- **TxButton**: one control per transaction; the label morphs through waiting, confirming (a dashed bar marches on its base) and confirmed; the status line gives the link or the reason it failed.
- **Note**: bordered paper, no tint. **ErrorPanel**: alarm border, plain explanation, one way out.

## Do's and Don'ts

**Do**
- Draw state as a mark plus a word.
- Keep every figure traceable to a receipt or a transaction.
- Replay only what the chain recorded, and say that quiet stretches are fast-forwarded.
- Explain refusals in the contract's terms and say what to do next.

**Don't**
- Don't use hi-vis for warnings or decoration.
- Don't ship motion that cannot be stopped: every loop gets a pause, every replay a skip, and reduced motion shows the finished state.
- Don't add shadows, gradients, glass, pills, eyebrows, or numbered markers except for a real sequence.
- Don't animate keyboard-triggered actions, or anything that a user repeats many times a day.
