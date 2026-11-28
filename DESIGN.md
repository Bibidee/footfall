---
name: Footfall
description: The Sequencer. A programme is a small instrument: wallets are tracks, a payment lights a pad, the repeat interval is the cable between two pads, and the contract's verdict is a display.
colors:
  concrete: "#ffffff"
  paper: "#f4f2ec"
  sunk: "#e6e3da"
  chassis-hi: "#f3f1eb"
  chassis-lo: "#e4e1d9"
  ink: "#1d1d1b"
  mid: "#57544c"
  rule: "#d3cfc4"
  edge: "#7d7a71"
  led: "#ff5a1f"
  led-ink: "#ad3409"
  go: "#0b8a5f"
  go-ink: "#087a52"
  hivis: "#ffd23f"
  alarm: "#b42a17"
  lcd: "#1b1a18"
  lcd-ink: "#ff7a45"
  lcd-soft: "#ffd9c9"
  lcd-mid: "#a9a59a"
  lcd-go: "#4ade9d"
typography:
  display:
    fontFamily: "Big Shoulders Display, Arial Narrow, sans-serif"
    fontSize: "clamp(3.25rem, 7.2vw, 6.75rem)"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.01em"
  heading:
    fontFamily: "Big Shoulders Display, Arial Narrow, sans-serif"
    fontSize: "1.875rem to 3.75rem"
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
  silkscreen:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    letterSpacing: "0.18em"
  data:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "18px"
  xl: "28px"
  pill: "9999px"
spacing:
  unit: "4px"
  control: "44px"
components:
  button-default:
    backgroundColor: "{colors.ink}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    height: "44px"
  button-hivis:
    backgroundColor: "{colors.hivis}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "44px"
  input:
    backgroundColor: "{colors.sunk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
  device:
    backgroundColor: "{colors.chassis-hi}"
    rounded: "{rounded.xl}"
  lcd:
    backgroundColor: "{colors.lcd}"
    textColor: "{colors.lcd-ink}"
    rounded: "{rounded.md}"
---

# Design System: Footfall

## Overview

**Creative North Star: "The Sequencer"**

Footfall's claim is that a merchant paid twice, a set time apart, is the unit of success. The interface is an instrument built around that gap. A programme is drawn the way a step sequencer draws a pattern: every enrolled wallet is a track, the programme window is cut into steps, a payment lights the pad it falls on, and the repeat interval is a dashed cable from the first lit pad to the moment a repeat starts to count. A second payment that arrives after that moment lights its pad with a ringed jade LED: the wallet has activated. Underneath, two small displays show what the contract did with the money.

It is a light instrument on a white page. The chassis is a warm grey with a lit top edge and a shaded bottom edge, pads stand proud when they are lit, knobs sit on the panel, displays are sunk into it. That depth is real, not decoration: a pad that is lit is raised, a wallet that has not paid is an empty well. The page around it stays quiet and plain-spoken.

The instrument is also a question. Two knobs, the repeat interval and the minimum payment, re-run the same recorded payments under another policy and say who would have qualified. The answer is computed in the browser from what the chain recorded, labelled "What if · not on chain", and written nowhere.

**Key Characteristics:**
- The instrument as the signature: tracks, pads, LEDs, a cable for the repeat interval, a playhead for the replay, displays for the verdict.
- One pure function draws the programme at any step of its recorded life (`lib/replay.ts`, `stateAt`). The landing hero plays it over time, the explainer scrubs it with the scroll, and both end on the contract's own figures.
- The knobs: a what-if over the real payments (`lib/whatif.ts` mirrors the contract's activation rule; `lib/sequencer.ts` decides where the lights go and which values a knob stops at). Both are unit tested.
- A four-part alphabet (an empty well, a pad with an orange LED, a pad with a ringed jade LED, a bare grey LED) that is also the legend, the status icon and the progress meter.
- Condensed display numerals (Big Shoulders) at poster scale against a humanist text face (Plex Sans) and a mono face for data and displays.
- Motion that explains and can always be stopped: the replay has Skip, the ticker has Pause, scroll reveals are CSS only, and with reduced motion everything shows its finished state.
- Torn-edge receipts as the evidence object, laid on the chassis.

## Colors

A white page, warm grey instruments and near-black ink, with four signals that each do one job.

### Neutral
- **White** (#ffffff, token `concrete`): the page.
- **Paper** (#f4f2ec): plates on the page: forms, receipts, notes, the tier plates.
- **Sunk** (#e6e3da): recessed surfaces: pad wells, input fill.
- **Chassis** (#f3f1eb to #e4e1d9): the face of an instrument, lit at the top and shaded at the bottom.
- **Ink** (#1d1d1b): text and structure. 16.9:1 on white, 12.9:1 on the darkest chassis.
- **Mid** (#57544c): secondary text. 5.8:1 or better on every surface above, chassis included.
- **Rule** (#d3cfc4): soft dividers. **Edge** (#7d7a71): control boundaries, 3.2:1 or better against every surface above.

### Signal
- **LED** (#ff5a1f): what is happening or can be turned: the playhead, a knob's pointer, the first payment, the one word of the headline that is the point, the underline of every link. 3.1:1 on white and 5.6:1 on a display, so it is for large text and graphics only; small orange text uses **LED ink** (#ad3409, 6.4:1 on white, 4.9:1 on the chassis).
- **Go** (#0b8a5f): a wallet that has activated. The activated LED is jade and always keeps its ring. **Go ink** (#087a52) is the text version, 5.4:1 on white.
- **Hi-vis** (#ffd23f): money the builder has earned, paid or still claimable, and nothing else: the paid and earned segments of the money strip, the earned-money wash on a ledger track, the tier flag, the Claim button, the meter on a lit tier display. Never text, never a warning.
- **Alarm** (#b42a17): faults only (a refused action, an invalid field). 6.4:1 on white.

### Display
- **LCD** (#1b1a18) with orange (#ff7a45, 6.7:1), soft white (#ffd9c9, 13.3:1), mute (#a9a59a, 7.1:1) and jade (#4ade9d, 10.1:1) text: the programme display, the tier displays, the ticker, tooltips and code blocks.

### Named Rules
**The LED Rule.** Orange marks what is happening or can be turned. It is never a state, never a warning, and never small text on a light surface.
**The Earned Yellow Rule.** Hi-vis appears only where the builder has earned money, paid or claimable. If it is on screen, money was earned.
**The One Job Rule.** Each hue means one thing everywhere: ink structure, orange the live point, jade activation, yellow earned money, red faults. A colour is never added for variety, and no colour owns a whole band.
**The No Colour Alone Rule.** State is always a shape and a word; colour only reinforces it. An activated LED is ringed; an enrolled wallet is an empty well; every row says what it is.
**The Honest Knob Rule.** A what-if is always labelled as one, always says nothing is recorded on the chain, and says so when some payments are not drawn and the answer may differ.

## Typography

**Display Font:** Big Shoulders Display (700, 800), fallback Arial Narrow.
**Body Font:** IBM Plex Sans (400, 500, 600).
**Data Font:** IBM Plex Mono (400, 500), for addresses, hashes, receipts, code and every display.

**Character:** transit-board numerals over a plain, legible text face, with the small tracked capitals of a printed panel. The display face carries headlines and amounts; it never sets body copy.

### Hierarchy
- **Display** (800, clamp(3.25rem, 7.2vw, 6.75rem) on the landing page, clamp(3rem, 9vw, 7rem) on a programme, 0.95): the one sentence a page opens with. One per page.
- **Heading** (700, 1.875 to 3.75rem, 0.95): section titles and amounts.
- **Body** (400, 1rem, 1.5): measure 62 to 68ch.
- **Label** (500, 0.875rem): field labels, sentence case.
- **Silkscreen** (600, 0.6875rem, tracked 0.18em, capitals): what is printed on an instrument: the programme line, a knob's name, a row's status. It is a panel marking, not a label for a form or an eyebrow above a heading.
- **Data** (400, 0.8125rem, tabular): addresses and hashes.

### Named Rules
**The Silkscreen Rule.** Tracked capitals appear only on the instrument and on a few status words beside it; section titles and form labels are sentence case.
**The Tabular Rule.** Every amount and count uses tabular figures.

## Layout

A 12-column desktop grid inside an 80rem container (16 / 24 / 40px side padding at 375 / 640 / 1024). Pages are left-aligned and asymmetric. The landing hero puts the sentence on the left and the instrument on the right (5fr / 7fr); everything below is single-purpose sections separated by 80 to 112px of white. Spacing is a 4px base; tight groups 8 to 16px. Controls are 44px high on touch and 40px on fine pointers. Breakpoints: 640, 768, 1024, 1280. On a phone the instrument keeps every control and stacks: display, knobs in two columns, tracks with their labels above them, transport, then the two tier displays. Verified at 375, 390, 768, 1280 and 1440.

## Elevation & Depth

Depth is physical and has four levels. The **chassis** is the highest: a soft shadow beneath, a lit edge on top, a shaded edge below. A **raised** pad or button stands off its surface with a short shadow and a bright top edge. A **well** is cut into the surface (an inset shadow and a bright lower lip). A **display** is sunk deeper still. A **plate** is flat paper with a hairline and a lit top edge. Nothing else has a shadow. Focus is a 2px ink ring with a 2px offset on every surface.

## Shapes

Hardware corners: 28px on a chassis, 18px on a plate, 12px on a field or display, 8 to 9px on a pad, 4px on a legend swatch, and full circles for knobs, round buttons, LEDs and pills. Status is drawn with pads and LEDs. The logo is the idea: four step pads, the first lit orange, the last lit jade.

## Components

- **Device**: the chassis. Holds the sequencer on the landing page and the ledger on a programme.
- **Sequencer**: the landing instrument. A silkscreen line and the programme display (activated count, rehearsal label, window), two knobs, one track per wallet (up to five), the step numbers, transport buttons, and two tier displays. Decorative parts are hidden from assistive technology; the knobs and buttons are not, and a visually hidden paragraph gives the same facts as text.
- **Knob**: a rotary slider over a list of values. Arrow keys, Home and End step it; a drag turns it. It speaks its value. Its stops are the real policy, a quarter, half and double of it, and the first interval each activating payment would just miss (so turning it always shows something the chain's own timestamps decide).
- **Pad strip**: one wallet's track. The window is cut into 10 to 16 steps (about half an interval each); a payment lights its pad; the first counted payment is orange, the one that activates the wallet is a ringed jade LED, a payment that does not count is a bare grey LED; the dashed cable runs to where a repeat starts to count. The sequencer and the ledger draw tracks with the same component.
- **Round button**: a hardware transport button (Reset the knobs, Replay, Skip). Replay is lit orange.
- **Tier display**: the tier's amount on an LCD that lights when the money is earned, with a meter and one line of state. Earned and paid are lit with a yellow meter that fills; locked is dim and hatched; refunded is a dashed light panel. The programme page's tier plates use the same display.
- **Ledger**: a chassis holding an axis header, one row per wallet (a button) drawn as a pad strip, an evidence drawer with the two qualifying receipts, and a legend. Tier flags sit on the axis at the moment a tier was earned; the yellow wash is claimable money; the orange line is now.
- **Receipt**: a slip with display title, mono fields, torn edge and explorer link.
- **Money strip**: the deposit in a well, divided into paid to the builder, earned and unclaimed (both yellow), locked (soft hatch) and refunded (dashed). Amounts are printed on the large strip; the small one sits above a legend with amounts.
- **Score strip**: the activated count and the money, fixed to the top once a programme's header has scrolled away; hidden from assistive technology.
- **Activity ticker**: the featured programme's recorded events on a display, newest first, each with its transaction and the light it has everywhere else; pausable, stops on hover and focus, and is a hand-scrolled list with reduced motion.
- **Explainer**: the four beats of a grant told with the instrument, each beat's number on a pad that stands proud with its LED lit while it is the one shown; scrubbed by the scroll on a wide screen and stepped by hand on a phone or with reduced motion.
- **Spec plate / role plates**: the proof as a chassis with a jade LED for what is established and an orange one for what is not; the four roles as four plates, each drawn with the part of the mechanism it touches.
- **Button**: a pill, 44px, 2px border. Variants: default (ink), hivis (claim only), outline, quiet, ghost, alarm, link. Press sinks 1px and scales to .97; hover only where hover exists; disabled is sunk with mid text.
- **Input / Textarea / Select**: a well with an edge border; the well lifts to white and the border to ink on focus; 16px text on touch.
- **TxButton**: one control per transaction; the label morphs through waiting, confirming (a dashed bar marches on its base) and confirmed; the status line gives the link or the reason it failed.
- **Note**: a plate with an orange LED when the reader must weigh it. **ErrorPanel**: alarm border, plain explanation, one way out. **Tooltip**: a small display.

## Motion

- A lit pad rises 2px with a short spring; its LED pops in with the same spring. A lit tier display fills its meter. The orange playhead sweeps the tracks at a pace that fast-forwards quiet stretches. The instrument rises into place once on load; blocks below the first screen rise as they scroll in (CSS scroll-driven animation where supported).
- Everything that moves can be stopped: Skip on the replay, Pause on the ticker, and with reduced motion the instrument shows its finished state, the ticker is a list you scroll by hand, the explainer is stepped by hand, and no transition runs.
- Nothing that a user repeats many times a day is animated, and no keyboard-triggered action is.

## Do's and Don'ts

**Do**
- Draw state as a shape plus a word.
- Keep every figure traceable to a receipt or a transaction.
- Replay only what the chain recorded, and say that quiet stretches are fast-forwarded.
- Label every what-if, and say that nothing is recorded.
- Explain refusals in the contract's terms and say what to do next.

**Don't**
- Don't use hi-vis for warnings or decoration, or orange for a state.
- Don't set small text in the LED orange on a light surface.
- Don't ship motion that cannot be stopped: every loop gets a pause, every replay a skip, and reduced motion shows the finished state.
- Don't give a whole band a colour, and don't use shadows for anything but the four depths above.
- Don't add eyebrows above headings, or numbered markers except for a real sequence.
- Don't present a rehearsal as traction.
