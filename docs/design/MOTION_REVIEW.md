# Motion review

Reviewed against Emil Kowalski's design-engineering rules (`emil-design-eng`: decision framework and review checklist), the `choreograph` rules (one entrance per container, no uniform stagger, no stagger on keyboard-triggered UI), `animation-performance` (composite-only properties, name the cause) and the Vercel `react-view-transitions` skill. `review-animations` and `improve-animations` are reserved for explicit user invocation, so they were not run.

## What moves, and why
| Motion | Purpose | Driver | Properties |
|---|---|---|---|
| Ledger marks stamp in (first load) | Explanation: the evidence arrives in the order it happened. The one authored moment per page | CSS keyframes | opacity, transform |
| Count roll in the headline | Feedback: the number arrives once | CSS transition on generated content | transform |
| Press feedback on buttons | Feedback: the interface heard you | CSS transition | transform (.97), colours |
| Transaction label morph and marching bar | State indication: wallet, confirming, confirmed | CSS | opacity, filter (2px), transform |
| Evidence panel open and close | Preventing a jarring change | CSS transition | grid rows, opacity (the one layout animation) |
| Tooltip | Feedback | CSS keyframes | opacity, transform (origin-aware) |
| Route change | Continuity | native View Transition | cross-fade |
| Paid stamp | Feedback: the payment landed | CSS | opacity, transform |

## What deliberately does not move
Keyboard navigation and keyboard-triggered row toggles; polling updates (data refreshes silently every 20 s); anything the user does many times a day; sticky bars; links; focus.

## Before / After (findings from the review of this build)
| Before | After | Why |
|---|---|---|
| Rows slide in, then marks scale in, then bars draw (three entrances in one container) | Rows are static; marks stamp in; the interval bar only fades | One entrance per container (choreograph rule 1): content that is already there should not wait |
| Uniform stagger, 45 ms per row, capped at 14 rows | Decelerating cascade `280 * (1 - 1 / (1 + 0.55 i))`: early rows spread, later rows almost together, bounded to about 270 ms for any roster | Uniform delays read as a metronome; item 50 must not wait 50 steps |
| Mark enters from `scale(0.5)` | Stamps down from `scale(1.45)`; the activation lands from 1.9 and 130 ms later; extra payments only fade | Nothing appears from nothing; cause then effect; the lead moves most, decoration fades |
| Interval bar draws with `scaleX(0)` | Fades in 70 ms after its first mark | Decoration fades in place |
| Radix collapsible keyframes (restart when interrupted) | Grid-row transition on `.disclosure`: 220 ms open, 160 ms close, interruptible | Transitions retarget mid-flight; exits are faster than enters |
| Row toggles animate even from the keyboard | `onClick` with `detail === 0` (keyboard) sets `no-anim` | Never animate keyboard-initiated actions |
| Count roll 420 ms, digits as DOM text (copied and extracted as `0123456789`) | 280 ms, digits are generated content | Under 300 ms; the DOM text is only the real number |
| Marching dashes animate `background-position` (repaint every frame) | Dashes live in a pseudo-element moved with `translateX` | Composite-only; cause named: paint tier |
| Tooltip keyframe replays on every hover | Subsequent tooltips are instant (`data-[state=instant-open]:animate-none`) | Skip delay and animation after the first |
| Button label swapped instantly between states | 180 ms opacity + 2 px blur cross-fade | A state change should be visible; blur masks the swap |
| `.link:hover` ungated | `@media (hover: hover) and (pointer: fine)` (Tailwind v4's `hover:` is already gated) | No sticky hover on touch |
| Page transition: browser default 250 ms | `page-fade`: 120 ms out, 180 ms in, ease-out; off under reduced motion | Exit faster than enter; lateral navigation gets no slide |
| Paid ticket slid in as a whole | Only the "Paid" label stamps (220 ms) | Animate what changed |

## Reduced motion
`prefers-reduced-motion: reduce` removes movement (stamp, cascade, roll, march, route transition, disclosure height) and keeps state changes visible: the transaction label still changes, the pending bar is static, the disclosure fades. Verified in a browser: no animation is running after load, ledger marks have `animation-name: none`; with motion allowed the marks do animate (`mark-in`, `mark-big`, `fade-soft`).

## Performance
Everything above is compositor-friendly except the disclosure (layout, bounded to one small panel) and the label blur (paint, 180 ms, 2 px). No `will-change`, no `transition: all`, no per-frame React state. Verified from code and a CPU-throttled run; a recording on a real mid-range phone is still needed.

## Known deviation
The Vercel skill says `ViewTransition` needs no flag. That is true for newer Next.js; the installed Next 15.5.29 only bundles it behind `experimental.viewTransition` and exports it as `unstable_ViewTransition`. The app uses that, and a browser check confirms `document.startViewTransition` runs on route change.
