# Creative direction

**Current: The Sequencer (chosen by the user on 28 Nov 2026).** `DESIGN.md` is the current system; the section "The Sequencer" below records how it was chosen. The rest of this file is the original direction, **The Tally**, kept as history: it shipped to production and was replaced on the branch.

## The Sequencer

The first redesign of the landing page (a white page with yellow, green and blue bands over the Tally's ledger) was judged generic by the user. Two directions were then drawn and rejected: a blueprint ("too heavy") and a loyalty punch card ("generic, a lot of people use it"). The user also ruled out copying another submission's look (cream paper, serif italics, a wax seal). Six sketches were drawn from the real figures of programme #1 and the user chose **D, the sequencer**:

| Sketch | Idea |
| --- | --- |
| Seismograph | the gap drawn as a measured trace, with a red accent on grid paper |
| Receipt | a thermal receipt on a deep green field |
| Ripples | concentric rings spreading from each payment |
| Isotype | pictogram counts of coins |
| **Sequencer (chosen)** | wallets are tracks, a payment lights a pad, the interval is a cable, two knobs ask "what if" |
| Plate | an engraved spec plate |

**Idea.** A programme is a small instrument. The window is cut into steps; every enrolled wallet is a track; a payment lights the pad it falls on; the repeat interval is a dashed cable to the moment a repeat starts to count; a second payment after that moment lights a ringed jade LED (the wallet has activated); two displays show what the contract did with the money. Two knobs (the repeat interval and the minimum payment) re-run the same recorded payments under another policy: at 2:25 the first wallet's second payment, which came 2:24 after its first, would have missed.

**Where it appears.** Everything: the landing hero (the live replay of programme #1 with the knobs), the explainer (the same instrument scrubbed by the scroll), the programme ledger (the same tracks, with receipts under each row), the tier displays, the ticker (a display), the proof (a spec plate), the forms (wells), the buttons (pills), the receipt (a slip on the chassis).

**What stays true.** Every figure is read from the chain; a rehearsal is labelled as one; a what-if is labelled as one and says nothing is recorded; every loop can be paused and every replay skipped; reduced motion shows the finished state. Test evidence: `TEST_REPORT.md`.

# The original direction: The Tally (superseded)

See `direction-board.png`.

**Idea.** Footfall's claim is that a merchant paid twice, a set time apart, is the unit of success. The interface is
built around that gap. Every enrolled wallet is a row on a shared time axis with two marks and the repeat interval
between them; tiers and escrow are drawn on the same axis as the evidence. The ledger replaces the card grid and
is the one memorable element; everything around it is quiet.

**Product personality.** A counting register and a thermal receipt: exact, plain, a little industrial. Not fintech
gloss, not crypto neon.

**Research (knowledge-based, not live browsing).** Linear and Stripe Dashboard for density and tabular numerals;
Etherscan for evidence-first transaction presentation (and what to improve: its hierarchy); transit departure boards
and turnstile counters for the condensed-numeral voice; thermal receipts for the evidence object; Bloomberg-style
ledgers for column discipline. UI UX Pro Max's generated system (navy/green, Fira) was reviewed and rejected as the
generic enterprise default.

**System.** Light only (read outdoors on a phone). Concrete `#DEDFDA` ground, paper `#F4F3EE` for evidence, ink
`#121515`, hi-vis `#F2C200` for earned money only, stamp blue `#1B3FD0` for on-chain links, alarm `#C0301C` for errors.
Big Shoulders Display (numerals, headings) + IBM Plex Sans (text) + IBM Plex Mono (addresses, hashes, receipts only),
self-hosted. Radius 2px, 1px rules, no shadows, drawn SVG status marks (square, filled square, ringed square), not
pills or unicode glyphs. 4px spacing grid, 12-column desktop grid, breakpoints 375 / 768 / 1280.

**Pages.** Landing (the live mainnet rehearsal programme drawn as the ledger; real data), Create programme (policy
reads as a sentence while you type; economic check beside each tier), Programme (ledger, escrow, tiers, claim/refund),
Merchant view (invoice, link, QR, progress on the axis), Checkout (a receipt that becomes real), Evidence (expand a
row to the two receipts), Integrate.

**Motion.** One authored moment (ledger draws in, 40ms stagger, ease-out, transform/opacity); counter roll on count
change; pending-to-confirmed transaction state on the control itself; height transition for evidence; native view
transitions between routes; press scale .97; nothing on keyboard actions; full reduced-motion path.

**Deliberate deviations from the skills.** Taste Skill wants photography; Footfall has none, the live ledger is the
visual. Impeccable bans the big-number hero, so the count lives inside the ledger and the headline is a sentence.
shadcn is re-skinned, not used as shipped.

**Update (28 Nov 2026).** The landing page and the programme header were redesigned: the page is now white, signal green marks an activated wallet, yellow means money earned (paid or claimable), and the first screen is a live stage that replays the featured programme. `DESIGN.md` is the current system; this file records the original direction.
