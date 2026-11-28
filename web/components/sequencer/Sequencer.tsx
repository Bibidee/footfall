"use client";
import { useMemo, type ReactNode } from "react";
import { CountRoll } from "@/components/ledger/CountRoll";
import { Knob } from "@/components/sequencer/Knob";
import { PadStrip } from "@/components/sequencer/PadStrip";
import { depositLabel } from "@/components/stage/MoneyStrip";
import { TOKEN_SYMBOL, chain } from "@/lib/config";
import type { ProgramView, Timeline } from "@/lib/data";
import { fmtAmount, fmtClock, fmtDuration, fmtSpan, fmtToken, short } from "@/lib/format";
import { amountLadder, fmtKnobTime, fractionOf, gateFor, intervalLadder, ledsFor, padCenter, spanOf, stepCount } from "@/lib/sequencer";
import { stateAt, type ReplayEvent, type ReplayState } from "@/lib/replay";
import { whatIf, type Outcome, type Rules, type WhatIf } from "@/lib/whatif";
import { cn } from "@/lib/utils";

/** Keeps a number with its unit ("2 m", "24 s", "07:29 AM") on one line; the rest of the sentence may still wrap. */
const tight = (text: string) => text.replace(/(\d) (m|s|h|d|AM|PM)\b/g, "$1 $2");

/** What the visitor has turned the two knobs to. A value is stored only when it differs from the programme's real policy. */
export type Pick = { gap?: number; amount?: bigint };
export type Knobs = { pick: Pick; onPick: (next: Pick) => void };

const LABEL_COL = "md:grid-cols-[7rem_minmax(0,1fr)] md:gap-x-3.5";

/** The knob positions of a programme: the values it stops at, where the real policy sits among them, and the rules a pick amounts to. */
export function useKnobs(v: ProgramView, pick: Pick) {
  const gaps = useMemo(() => intervalLadder(v), [v]);
  const amounts = useMemo(() => amountLadder(v), [v]);
  const realGap = Math.max(0, gaps.indexOf(v.minGap));
  const realAmount = Math.max(0, amounts.indexOf(v.program.terms.minAmount));
  const gi = pick.gap !== undefined && gaps.includes(pick.gap) ? gaps.indexOf(pick.gap) : realGap;
  const ai = pick.amount !== undefined && amounts.includes(pick.amount) ? amounts.indexOf(pick.amount) : realAmount;
  const changed = gi !== realGap || ai !== realAmount;
  const rules: Rules | undefined = changed ? { minGap: gaps[gi], minAmount: amounts[ai] } : undefined;
  const result = useMemo<WhatIf | undefined>(() => (rules ? whatIf(v, rules) : undefined), [v, rules?.minGap, rules?.minAmount]); // eslint-disable-line react-hooks/exhaustive-deps
  return { gaps, amounts, gi, ai, realGap, realAmount, changed, rules, result };
}

/** The length of one step in words a person would say: "1 min", "4 h", "1.9 d". */
function fmtStep(secs: number) {
  const one = (x: number) => String(Math.round(x * 10) / 10);
  if (secs < 60) return `${one(secs)} s`;
  if (secs < 3600) return `${one(secs / 60)} min`;
  if (secs < 86400) return `${one(secs / 3600)} h`;
  return `${one(secs / 86400)} d`;
}

function tierWord(s: ReplayState, n: 0 | 1) {
  return s.refunded[n] ? "refunded" : s.claimed[n] ? "paid" : s.tierEarned[n] ? "earned" : "locked";
}

export const TIER_TEXT = {
  locked: "locked",
  earned: "earned, unclaimed",
  paid: "paid to builder",
  refunded: "refunded to funder",
  would: "would be earned",
  wouldnot: "would not be earned",
} as const;
export type TierTone = keyof typeof TIER_TEXT;

/** One of the two outputs: the tier's amount on a small display that lights when the money is earned. The programme page uses the same display for its tiers. */
export function TierOutput({ n, amount, tone, className }: { n: 1 | 2; amount: bigint; tone: TierTone; className?: string }) {
  const lit = tone === "earned" || tone === "paid" || tone === "would";
  const refunded = tone === "refunded";
  const figure = fmtToken(amount);
  // A large amount keeps every digit: the figure steps down in size instead of being cut or pushing the display wider than its panel
  const size = figure.length <= 7 ? "text-[2.5rem]" : figure.length <= 11 ? "text-[2rem]" : figure.length <= 15 ? "text-[1.625rem]" : "text-[1.375rem]";
  return (
    <div
      data-tier={n}
      data-state={tone}
      className={cn(
        "flex min-h-[6.25rem] min-w-0 flex-col justify-between rounded-lg p-3.5",
        className,
        refunded ? "bg-paper text-ink outline-2 -outline-offset-2 outline-dashed outline-edge" : "lcd",
        !lit && !refunded && "text-lcd-mid",
        lit && "text-white",
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className={cn("font-display leading-none font-extrabold tabular-nums", size)}>{figure}</span>
        <span className={cn("font-mono text-xs font-medium", refunded ? "text-mid" : lit ? "text-lcd-soft" : "text-lcd-mid")}>{TOKEN_SYMBOL}</span>
      </div>
      <p className={cn("mt-2 font-mono text-[0.6875rem] leading-snug tracking-wide uppercase", refunded ? "text-mid" : lit ? "text-lcd-soft" : "text-lcd-mid")}>
        Tier {n} · {TIER_TEXT[tone]}
      </p>
      <div
        className={cn(
          "mt-2.5 h-2 overflow-hidden rounded-full",
          refunded ? "border-2 border-dashed border-edge" : tone === "locked" || tone === "wouldnot" ? "hatch-soft bg-transparent opacity-60 [--edge:#6f6c63]" : "bg-[#3a3935]",
        )}
      >
        {lit && <div key={tone} className={cn("h-full origin-left rounded-full bg-lcd-hi motion-safe:animate-bar-fill", tone === "would" && "opacity-70")} />}
      </div>
    </div>
  );
}

function Row({
  t, v, n, state, rules, outcome, playheadPct, playing, playMs,
}: {
  t: Timeline; v: ProgramView; n: number; state: ReplayState; rules?: Rules; outcome?: Outcome;
  playheadPct: number; playing: boolean; playMs: number;
}) {
  const addr = t.address.toLowerCase();
  const gap = rules?.minGap ?? v.minGap;
  const all = useMemo(() => ledsFor(t, v, n, rules), [t, v, n, rules?.minGap, rules?.minAmount]); // eslint-disable-line react-hooks/exhaustive-deps
  const leds = rules ? all : all.filter((l) => state.shown.has(l.invoiceId.toString()));
  const isActivated = rules ? !!outcome?.second : state.activated.has(addr);
  const isPaid = rules ? !!outcome?.first : state.paid.has(addr);
  const waiting = !rules && isPaid && !isActivated && t.repeatEligibleAt !== undefined && state.playhead >= t.repeatEligibleAt;
  const label = rules
    ? isActivated ? "Would activate" : isPaid ? "Would not activate" : "No payment counts"
    : isActivated ? "Activated" : waiting ? "Awaiting repeat payment" : isPaid ? "First payment recorded" : "Enrolled";

  const gate = gateFor(leds, gap);
  const gateFrac = gate ? fractionOf(gate.to, v.start, v.end) : undefined;
  const firstLed = leds.find((l) => l.kind === "first");
  const x1 = firstLed ? padCenter(firstLed.step, n) : undefined; // a pad's light is in its middle
  const span = spanOf(leds);
  const x2 = span ? padCenter(span.go.step, n) : undefined;
  // What the lights mean, said once on the row: where the repeat counts from, then how far apart the two payments were
  const note = span
    ? tight(`${fmtSpan(span.seconds)} apart`)
    : gate && firstLed && gateFrac !== undefined && gate.to < v.end ? tight(`repeat counts from ${fmtClock(gate.to)}`) : undefined;
  const noteLeft = span && x1 !== undefined && x2 !== undefined ? ((x1 + x2) / 2) * 100 : (gateFrac ?? 0) * 100;

  return (
    <li className={cn("grid items-center gap-y-1 py-2", LABEL_COL)} data-stage-row data-lit={isActivated ? "activated" : isPaid ? "paid" : "idle"}>
      <div className="flex items-baseline justify-between gap-3 md:block">
        <span className={cn("font-mono text-[0.8125rem]", isPaid ? "text-ink" : "text-mid")}>{short(t.address)}</span>
        <span className={cn("silk md:mt-1.5 md:block", isActivated && "text-ink")}>{label}</span>
      </div>
      <div className="min-w-0">
        <div className="relative h-4 text-[11px] leading-4 whitespace-nowrap text-mid">
          {/* Positioned by its own width as well as its place (left: p, shifted back by p of its width), so it can never hang outside the track */}
          {note && (
            <span
              className="absolute flex items-center gap-1.5 font-mono transition-opacity duration-500"
              style={{ left: `${noteLeft}%`, transform: `translateX(-${noteLeft}%)` }}
            >
              {span && <span aria-hidden className="h-px w-3 bg-edge" />}{note}{span && <span aria-hidden className="h-px w-3 bg-edge" />}
            </span>
          )}
        </div>
        <PadStrip leds={leds} n={n} start={v.start} end={v.end} gap={gap} playhead={{ pct: playheadPct, on: playing && !rules, ms: playMs }} />
      </div>
    </li>
  );
}

function sentence(v: ProgramView, rules: Rules, w: WhatIf) {
  const tier = (i: 0 | 1) => `tier ${i + 1} ${w.tiers[i] ? "would be earned" : "would not be earned"}`;
  return `What if the repeat interval were ${fmtSpan(rules.minGap)} and the minimum ${fmtAmount(rules.minAmount)}: ${w.activated} of ${v.program.rosterSize} wallets would activate; ${tier(0)}, ${tier(1)}. Nothing is recorded on the chain.${w.complete ? "" : " Some payments are not drawn, so this may differ from what the chain would say."}`;
}

/**
 * The landing page's instrument: a programme drawn at one step of its recorded life. Wallets are tracks, the window is cut into
 * steps, a payment lights a pad (orange for the first, a ringed jade for the one that activates the wallet), the dashed cable is the
 * repeat interval, the orange line is the moment being replayed, and the two displays at the bottom are the deposit turning into paid
 * and returned money. The knobs ask the same question of the same payments under another policy (nothing is written anywhere).
 * It is purely a function of `step` and the knobs; the parent decides how the step advances.
 */
export function Sequencer({
  v, events, step, playhead, playing, playMs = 600, maxRows = 5, knobs, transport, className,
}: {
  v: ProgramView; events: readonly ReplayEvent[]; step: number;
  /** Where the line is heading (chain time); defaults to the last revealed moment. */
  playhead?: number;
  /** Whether the line is shown; defaults to being between the first and the last moment. */
  playing?: boolean;
  playMs?: number; maxRows?: number;
  /** When given, the knobs turn and the device answers "what if". Without it they are dials that show the real policy. */
  knobs?: Knobs;
  /** Round buttons at the foot of the device. */
  transport?: ReactNode;
  className?: string;
}) {
  const state = useMemo(() => stateAt(v, events, step), [v, events, step]);
  const k = useKnobs(v, knobs?.pick ?? {});
  const n = useMemo(() => stepCount(v.end - v.start, v.minGap), [v.start, v.end, v.minGap]);
  const rows = v.timelines.slice(0, maxRows);
  const what = k.rules && k.result ? { rules: k.rules, result: k.result } : undefined;
  const isPlaying = playing ?? (state.step > 0 && state.step < events.length);
  const playheadPct = fractionOf(playhead ?? state.playhead, v.start, v.end) * 100;
  const t = v.program.terms;

  const activated = what ? what.result.activated : state.activated.size;
  const tone = (i: 0 | 1): TierTone => (what ? (what.result.tiers[i] ? "would" : "wouldnot") : (tierWord(state, i) as TierTone));
  const stepSeconds = (v.end - v.start) / n;

  const setGap = (i: number) => knobs?.onPick({ ...knobs.pick, gap: k.gaps[i] === v.minGap ? undefined : k.gaps[i] });
  const setAmount = (i: number) => knobs?.onPick({ ...knobs.pick, amount: k.amounts[i] === t.minAmount ? undefined : k.amounts[i] });

  return (
    <div className={cn("device p-4 sm:p-6 md:p-8", className)} data-stage data-step={state.step} data-whatif={what ? "on" : "off"}>
      <div aria-hidden className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <p className="silk pt-1.5"><span className="block">Footfall · Programme #{v.id.toString()}</span><span className="mt-2 block">{chain.name}</span></p>
        <div className="lcd w-full min-w-0 px-4 py-3 text-[0.9375rem] leading-snug sm:w-[18.5rem]" data-lcd>
          <p className="font-medium text-lcd-soft uppercase"><CountRoll value={activated} /> / {v.program.rosterSize} activated</p>
          <p className="mt-0.5 text-[0.8125rem] uppercase">
            {what ? (what.result.complete ? "What if · not on chain" : "What if · some payments unseen") : `${v.rehearsal ? "Rehearsal" : "Live"} · ${fmtDuration(v.end - v.start)}`}
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 sm:flex sm:flex-wrap sm:items-center sm:gap-x-12">
        <Knob
          name="interval" label="Repeat interval" count={k.gaps.length} index={k.gi} realIndex={k.realGap} valueText={fmtKnobTime(k.gaps[k.gi])}
          onChange={knobs ? setGap : undefined}
        />
        <Knob
          name="minimum" label={`Minimum ${TOKEN_SYMBOL}`} count={k.amounts.length} index={k.ai} realIndex={k.realAmount} valueText={fmtToken(k.amounts[k.ai])}
          onChange={knobs ? setAmount : undefined}
        />
      </div>

      <ul aria-hidden className="mt-5 divide-y divide-[#d3cfc4]">
        {rows.map((tl) => (
          <Row
            key={tl.address} t={tl} v={v} n={n} state={state} rules={what?.rules} outcome={what?.result.outcomes.get(tl.address.toLowerCase())}
            playheadPct={playheadPct} playing={isPlaying} playMs={playMs}
          />
        ))}
      </ul>
      <div aria-hidden className={cn("grid items-center", LABEL_COL)}>
        <p className="silk hidden md:block">Step {fmtStep(stepSeconds)}</p>
        <div className="grid font-mono text-[10px] text-mid md:text-[10.5px]" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {Array.from({ length: n }, (_, s) => <span key={s} className="text-center">{s + 1}</span>)}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        {transport && <div className="flex shrink-0 items-center gap-3">{transport}</div>}
        <div role="img" aria-label={depositLabel(state.money)} className="grid min-w-0 flex-1 grid-cols-2 gap-3 md:gap-4">
          <TierOutput n={1} amount={t.amount1} tone={tone(0)} />
          <TierOutput n={2} amount={t.amount2} tone={tone(1)} />
        </div>
      </div>

      <p className="sr-only" aria-live="polite">{what ? sentence(v, what.rules, what.result) : ""}</p>
    </div>
  );
}

/** Same footprint as the live device, so nothing moves when the chain answers. */
export function SequencerSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="device p-4 sm:p-6 md:p-8" aria-busy="true" aria-label="Reading the programme from the chain">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <span className="mt-1.5 h-3 w-60 rounded bg-sunk motion-safe:animate-pulse-slow" />
        <div className="lcd h-[4.25rem] w-full sm:w-[18.5rem]" />
      </div>
      <div className="mt-6 flex gap-12"><span className="size-16 rounded-full bg-sunk" /><span className="size-16 rounded-full bg-sunk" /></div>
      <ul className="mt-5 divide-y divide-[#d3cfc4]">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className={cn("grid items-center gap-y-1 py-2", LABEL_COL)}>
            <span className="h-3 w-24 rounded bg-sunk motion-safe:animate-pulse-slow" style={{ animationDelay: `${i * 120}ms` }} />
            <div><div className="h-4" /><div className="h-11 rounded-[9px] bg-sunk md:h-14" /></div>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        <div className="hidden w-[11.625rem] shrink-0 md:block" />
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 md:gap-4"><div className="lcd min-h-[6.25rem]" /><div className="lcd min-h-[6.25rem]" /></div>
      </div>
    </div>
  );
}
