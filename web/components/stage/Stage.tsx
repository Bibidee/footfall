"use client";
import { useMemo } from "react";
import { Mark, type MarkKind } from "@/components/brand/Mark";
import { MoneyStrip } from "@/components/stage/MoneyStrip";
import type { ProgramView, Timeline } from "@/lib/data";
import { fmtClock, fmtSpan, fmtStamp, short } from "@/lib/format";
import { axisTicks, pctOf } from "@/lib/ledger-geometry";
import { stateAt, type ReplayEvent, type ReplayState } from "@/lib/replay";
import { cn } from "@/lib/utils";

/** Keeps a number with its unit ("2 m", "24 s", "07:29 AM") on one line; the rest of the sentence may still wrap. */
const tight = (text: string) => text.replace(/(\d) (m|s|h|d|AM|PM)\b/g, "$1\u00A0$2");

const flagShift = (pct: number) => (pct < 22 ? "translateX(-6px)" : pct > 78 ? "translateX(calc(-100% + 6px))" : "translateX(-50%)");

function Flag({ pct, shown, dashed, children }: { pct: number; shown: boolean; dashed?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "heading absolute top-0 border-2 px-2 py-0.5 text-sm whitespace-nowrap transition-opacity duration-300 ease-out motion-reduce:transition-none md:text-base",
        dashed ? "border-dashed border-mid bg-sunk" : "border-ink bg-hivis",
        shown ? "opacity-100" : "opacity-0",
      )}
      style={{ left: `${pct}%`, transform: flagShift(pct) }}
    >
      {children}
    </span>
  );
}

type Geometry = { ticks: { at: number; label: string }[]; tierPct: [number | undefined, number | undefined]; playheadPct: number; playing: boolean; playMs: number };

function Row({ t, v, state, g }: { t: Timeline; v: ProgramView; state: ReplayState; g: Geometry }) {
  const addr = t.address.toLowerCase();
  const isActivated = state.activated.has(addr);
  const isPaid = state.paid.has(addr);
  const kind: MarkKind = isActivated ? "activated" : isPaid ? "payment" : "enrolled";
  const waiting = isPaid && !isActivated && t.repeatEligibleAt !== undefined && state.playhead >= t.repeatEligibleAt;
  const label = isActivated ? "Activated" : waiting ? "Awaiting repeat payment" : isPaid ? "First payment recorded" : "Enrolled";
  const first = t.marks.find((m) => m.role === "first");
  const barFrom = first ? pctOf(first.at, v.start, v.end) : undefined;
  const barTo = first ? pctOf(first.at + v.minGap, v.start, v.end) : undefined;
  const firstShown = first ? state.shown.has(first.invoiceId.toString()) : false;
  // What the marks mean, said once on the row: the gap between the two payments against the interval the policy asked for
  const act = t.marks.find((m) => m.role === "activation");
  const note = act && first && state.shown.has(act.invoiceId.toString())
    ? tight(`${fmtSpan(act.at - first.at)} apart; the interval is ${fmtSpan(v.minGap)}`)
    : first && firstShown && t.repeatEligibleAt !== undefined ? tight(`repeat counts from ${fmtClock(t.repeatEligibleAt)}`) : undefined;
  const noteAt = Math.max(36, pctOf((act ?? first)?.at ?? v.start, v.start, v.end) + 6);
  return (
    <li className="border-b border-rule py-2.5 last:border-b-0" data-stage-row>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <Mark kind={kind} className={cn("size-5", kind === "activated" && "mx-[3px]")} />
          <span className="font-mono text-[0.8125rem]">{short(t.address)}</span>
        </span>
        <span className={cn("text-sm", isActivated ? "font-semibold" : "text-mid")}>{label}</span>
      </div>
      <div className="relative mx-3 mt-1 h-10 md:h-11">
        {g.ticks.map((k) => <span key={k.at} className="absolute inset-y-0 w-px bg-rule/70" style={{ left: `${pctOf(k.at, v.start, v.end)}%` }} />)}
        {([0, 1] as const).map((n) => g.tierPct[n] !== undefined && (
          <span key={n}>
            {/* Earned and not yet claimed: the money is waiting for the builder, so the track turns yellow from the moment it was earned */}
            <span
              className={cn("absolute inset-y-0 right-0 bg-hivis transition-opacity duration-500 ease-out motion-reduce:transition-none", state.tierEarned[n] && !state.claimed[n] ? "opacity-100" : "opacity-0")}
              style={{ left: `${g.tierPct[n]}%` }}
            />
            <span
              className={cn("absolute inset-y-0 border-l-2 border-dashed border-ink transition-opacity duration-300 motion-reduce:transition-none", state.tierEarned[n] ? "opacity-100" : "opacity-0")}
              style={{ left: `${g.tierPct[n]}%` }}
            />
          </span>
        ))}
        {barFrom !== undefined && barTo !== undefined && barTo > barFrom && (
          <>
            <span
              className={cn(
                "interval absolute top-1/2 h-2 origin-left -translate-y-1/2 transition-transform duration-500 ease-out motion-reduce:transition-none",
                firstShown ? "scale-x-100" : "scale-x-0",
              )}
              style={{ left: `${barFrom}%`, width: `${barTo - barFrom}%` }}
            />
            <span
              className={cn("absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-ink transition-opacity duration-500 motion-reduce:transition-none", firstShown ? "opacity-100" : "opacity-0")}
              style={{ left: `${barTo}%` }}
            />
          </>
        )}
        {t.marks.map((m) => {
          const shown = state.shown.has(m.invoiceId.toString());
          const k: MarkKind = m.role === "first" ? "payment" : m.role === "activation" ? "activated" : "extra";
          return (
            <span
              key={m.invoiceId.toString()}
              className={cn(
                "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-[opacity,scale] duration-300 ease-out motion-reduce:transition-none",
                shown ? "scale-100 opacity-100" : "scale-[1.8] opacity-0",
              )}
              style={{ left: `${pctOf(m.at, v.start, v.end)}%` }}
            >
              <Mark kind={k} className={k === "extra" ? "size-2.5" : "size-6"} />
            </span>
          );
        })}
        <span
          className={cn(
            "absolute top-1/2 -translate-y-1/2 font-mono text-[11px] leading-tight text-mid transition-opacity duration-500 motion-reduce:transition-none md:text-xs",
            note ? "opacity-100" : "opacity-0", noteAt > 58 ? "right-0 text-right" : "max-w-[55%]",
          )}
          style={noteAt > 58 ? undefined : { left: `${noteAt}%` }}
        >
          {note}
        </span>
        <span
          className={cn("absolute inset-y-0 w-0.5 bg-ink transition-[left,opacity] ease-linear motion-reduce:transition-none", g.playing ? "opacity-100" : "opacity-0")}
          style={{ left: `${g.playheadPct}%`, transitionDuration: `${g.playing ? g.playMs : 0}ms, 200ms` }}
        />
      </div>
    </li>
  );
}

/**
 * The landing page's machine: a programme drawn at one step of its recorded life. Wallets are rows on one time axis, payments are
 * marks, the dashed bar is the repeat interval, the dashed vertical line is the moment a tier was earned, and the strip underneath
 * is the deposit turning into paid and returned money. It is purely a function of `step`; the parent decides how the step advances.
 * Decorative for assistive technology: the parent supplies the text summary and the link to the real ledger.
 */
export function Stage({
  v, events, step, playhead, playing, playMs = 600, maxRows = 5, className,
}: {
  v: ProgramView; events: readonly ReplayEvent[]; step: number;
  /** Where the line is heading (chain time); defaults to the last revealed moment. */
  playhead?: number;
  /** Whether the line is shown; defaults to being between the first and the last moment. */
  playing?: boolean;
  playMs?: number; maxRows?: number; className?: string;
}) {
  const state = useMemo(() => stateAt(v, events, step), [v, events, step]);
  const rows = v.timelines.slice(0, maxRows);
  const ticks = useMemo(() => axisTicks(v.start, v.end), [v.start, v.end]);
  const tierPct: Geometry["tierPct"] = [
    v.tierEarnedAt[0] !== undefined ? pctOf(v.tierEarnedAt[0], v.start, v.end) : undefined,
    v.tierEarnedAt[1] !== undefined ? pctOf(v.tierEarnedAt[1], v.start, v.end) : undefined,
  ];
  const g: Geometry = { ticks, tierPct, playheadPct: pctOf(playhead ?? state.playhead, v.start, v.end), playing: playing ?? (state.step > 0 && state.step < events.length), playMs };
  const together = tierPct[0] !== undefined && tierPct[1] !== undefined && Math.abs(tierPct[0] - tierPct[1]) < 20;
  return (
    <div aria-hidden className={cn("border-2 border-ink bg-paper", className)} data-stage data-step={state.step}>
      <div className="border-b-2 border-ink px-4 pt-3 pb-2">
        <div className="relative mx-3 h-[3.75rem]">
          {/* Moments the chain recorded: tiers earned (yellow: money earned) and tiers that were never earned and went back (dashed) */}
          {tierPct[0] !== undefined && <Flag pct={tierPct[0]} shown={state.tierEarned[0]}>{together ? "Tiers 1 and 2 earned" : "Tier 1 earned"}</Flag>}
          {!together && tierPct[1] !== undefined && <Flag pct={tierPct[1]} shown={state.tierEarned[1]}>Tier 2 earned</Flag>}
          {([0, 1] as const).map((n) => state.refunded[n] && <Flag key={n} pct={100} shown dashed>Tier {n + 1} not earned</Flag>)}
          <span className="absolute bottom-0 left-0 font-mono text-[11px] text-mid"><span className="hidden md:inline">{fmtStamp(v.start)}</span><span className="md:hidden">start</span></span>
          {ticks.filter((k) => { const pc = pctOf(k.at, v.start, v.end); return pc >= 16 && pc <= 84; }).map((k) => (
            <span key={k.at} className="absolute bottom-0 -translate-x-1/2 font-mono text-[11px] text-mid max-md:[&:nth-child(even)]:hidden" style={{ left: `${pctOf(k.at, v.start, v.end)}%` }}>{k.label}</span>
          ))}
          <span className="absolute right-0 bottom-0 font-mono text-[11px] text-mid"><span className="hidden md:inline">{fmtStamp(v.end)}</span><span className="md:hidden">end</span></span>
        </div>
      </div>

      <ul className="px-4">{rows.map((tl) => <Row key={tl.address} t={tl} v={v} state={state} g={g} />)}</ul>

      <div className="border-t-2 border-ink bg-sunk p-4">
        <MoneyStrip money={state.money} size="lg" legend="keys" />
      </div>
    </div>
  );
}
