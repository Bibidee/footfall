"use client";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFeatured } from "@/components/landing/FeaturedProvider";
import { Sequencer } from "@/components/sequencer/Sequencer";
import { usePrefersReducedMotion } from "@/components/stage/useReplay";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtDuration } from "@/lib/format";
import { buildReplay, stateAt, type ReplayEvent } from "@/lib/replay";
import { cn } from "@/lib/utils";

const BEATS = [
  { title: "Define", body: "The funder names the builder, 3 to 50 merchant wallets, the programme window, the minimum payment, the repeat interval and two reward tiers. That is the outcome being bought." },
  { title: "Commit", body: "The funder approves QUSDC and creates the programme. The whole grant moves into the contract in that one transaction, and the terms freeze." },
  { title: "Observe", body: "Enrolled merchants create invoices. Customers pay through the contract, which checks the payer, the window and that the merchant received exactly the invoice amount." },
  { title: "Unlock", body: "When enough merchants have been paid twice, a set time apart, a tier is earned and anyone can send it to the builder." },
  { title: "Recover", body: "After the end, tiers that were not earned go back to the funder. Nothing is left locked." },
] as const;

/** Where the scroll (0 to 1) switches from one beat to the next. */
const EDGES = [0, 0.12, 0.26, 0.56, 0.8, 1] as const;

/** The replay step at the end of each beat: before anything exists, the funded programme, the last activation, the last tier or claim, everything. */
function endsOf(events: readonly ReplayEvent[]) {
  let lastAct = -1, lastMark = -1, lastMoney = -1;
  events.forEach((e, i) => {
    if (e.kind === "mark") { lastMark = i; if (e.role === "activation") lastAct = i; }
    else if (e.kind === "tier" || e.kind === "claim") lastMoney = i;
  });
  const settle = (lastAct >= 0 ? lastAct : lastMark) + 1;
  const unlock = Math.max(settle, lastMoney + 1);
  return [-1, 0, settle, unlock, events.length] as const;
}

/** Scroll position (0 to 1) through a tall track whose sticky frame stays on screen. */
function useScrollProgress(track: RefObject<HTMLElement | null>, frame: RefObject<HTMLElement | null>, on: boolean) {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const calc = () => {
      raf = 0;
      const t = track.current, f = frame.current;
      if (!t || !f) return;
      const r = t.getBoundingClientRect();
      const span = r.height - f.offsetHeight - 16;
      setP(span > 0 ? Math.min(1, Math.max(0, (-r.top + 16) / span)) : 0);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(calc); };
    calc();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => { window.removeEventListener("scroll", queue); window.removeEventListener("resize", queue); if (raf) cancelAnimationFrame(raf); };
  }, [track, frame, on]);
  return p;
}

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 64rem)");
    setWide(q.matches);
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}

const WORD = ["locked", "earned", "claimed", "refunded"] as const;

/** One line of what the featured programme actually did at this beat, so the explanation is read off the chain, not asserted. */
function facts(beat: number, v: ProgramView, events: readonly ReplayEvent[], step: number) {
  const t = v.program.terms;
  const s = stateAt(v, events, step);
  if (beat === 0) return `Programme #${v.id}: ${v.program.rosterSize} wallets, minimum ${fmtAmount(t.minAmount)}, repeat interval ${fmtDuration(v.minGap)}. Tier 1 pays ${fmtAmount(t.amount1)} at ${t.threshold1} activated wallets, tier 2 pays ${fmtAmount(t.amount2)} at ${t.threshold2}.`;
  if (beat === 1) return `${fmtAmount(v.escrow.deposited)} deposited and locked.`;
  if (beat === 2) return `${s.activated.size} of ${v.program.rosterSize} wallets activated so far.`;
  const word = (n: 0 | 1) => (s.refunded[n] ? WORD[3] : s.claimed[n] ? WORD[2] : s.tierEarned[n] ? WORD[1] : WORD[0]);
  if (beat === 3) return `Tier 1 ${word(0)} (${fmtAmount(t.amount1)}), tier 2 ${word(1)} (${fmtAmount(t.amount2)}).`;
  return `${fmtAmount(s.money.paid)} paid to the builder, ${fmtAmount(s.money.returned)} returned to the funder, ${fmtAmount(s.money.locked)} still locked.`;
}

function Caption({ i, active, v, events, step, onPick }: { i: number; active: boolean; v?: ProgramView; events: readonly ReplayEvent[]; step: number; onPick?: () => void }) {
  const b = BEATS[i];
  return (
    <li
      aria-current={active ? "step" : undefined}
      className={cn("grid grid-cols-[3.5rem_1fr] gap-x-4 border-b border-rule py-5 transition-colors duration-300 first:border-t motion-reduce:transition-none md:grid-cols-[4rem_1fr] md:gap-x-5", active ? "text-ink" : "text-mid")}
    >
      {/* The beat's number sits on a pad that stands proud, with its LED lit, while that beat is the one being shown */}
      <span aria-hidden className="seq-pad relative grid size-14 place-items-center font-display text-3xl font-extrabold md:size-16 md:text-4xl" data-on={active ? "true" : "false"}>
        {active && <span className="seq-led" data-kind="first" style={{ top: "0.4rem" }} />}
        <span className={cn("mt-2", active ? "text-ink" : "text-mid")}>{i + 1}</span>
      </span>
      <div>
        <h3 className="heading text-3xl md:text-4xl">{onPick ? <button type="button" onClick={onPick} className="text-left underline-offset-4 hover:underline">{b.title}</button> : b.title}</h3>
        <p className="mt-2 max-w-[56ch]">{b.body}</p>
        {v && active && <p className="mt-3 max-w-[56ch] font-mono text-xs text-ink md:text-[0.8125rem]">{facts(i, v, events, step)}</p>}
      </div>
    </li>
  );
}

/**
 * "How a grant resolves", told with the featured programme itself. On a wide screen the stage stays on screen and the scroll position
 * plays the programme forward through four beats; on a phone, or with reduced motion, the same stage is stepped by hand. Without data
 * the four beats are plain text.
 */
export function Explainer() {
  const p = useFeatured();
  const v = p.status === "ready" ? p.view : undefined;
  const events = useMemo(() => (v ? buildReplay(v) : []), [v]);
  const n = events.length;
  const ends = useMemo(() => endsOf(events), [events]);
  const reduced = usePrefersReducedMotion();
  const wide = useWide();
  const scrolly = !!v && wide && !reduced;

  const track = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const progress = useScrollProgress(track, frame, scrolly);
  const [picked, setPicked] = useState(BEATS.length - 1);

  let beat: number = picked;
  let step: number = ends[picked];
  if (scrolly) {
    beat = EDGES.findIndex((e, i) => i > 0 && progress < e) - 1;
    if (beat < 0) beat = BEATS.length - 1;
    const f = (progress - EDGES[beat]) / (EDGES[beat + 1] - EDGES[beat]);
    if (beat <= 1) step = ends[beat];
    else {
      // inside a beat the programme moves through the recorded moments that belong to it
      const from = ends[beat - 1], span = ends[beat] - from;
      step = span <= 0 ? ends[beat] : from + 1 + Math.min(span - 1, Math.floor(f * span));
    }
  }

  const heading = <h2 id="how" className="heading text-4xl md:text-5xl">How a grant resolves</h2>;

  if (!v) {
    return (
      <section aria-labelledby="how" className="flex flex-col gap-6">
        {heading}
        <ol>{BEATS.map((_, i) => <Caption key={i} i={i} active={false} events={[]} step={0} />)}</ol>
      </section>
    );
  }

  const stage = <Sequencer v={v} events={events} step={step} playing={step > 0 && step < n} playMs={450} maxRows={5} />;

  if (scrolly) {
    return (
      <section aria-labelledby="how" className="flex flex-col gap-6">
        {heading}
        <div ref={track} className="min-h-[440vh]" data-explainer="scroll">
          <div ref={frame} className="sticky top-4 grid items-start gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)]">
            <ol>{BEATS.map((_, i) => <Caption key={i} i={i} active={i === beat} v={v} events={events} step={step} />)}</ol>
            {stage}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="how" className="flex flex-col gap-6" data-explainer="steps">
      {heading}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:gap-12">
        <div role="tablist" aria-label="Steps of a grant" className="grid grid-cols-5 gap-1 lg:hidden">
          {BEATS.map((b, i) => (
            <button
              key={b.title}
              role="tab"
              type="button"
              aria-selected={picked === i}
              aria-controls="explainer-panel-mobile"
              onClick={() => setPicked(i)}
              className={cn("min-h-11 rounded-full border-2 px-0.5 text-[0.8125rem] font-semibold transition-colors duration-[var(--dur-press)] sm:px-1 sm:text-sm", picked === i ? "border-ink bg-ink text-primary-foreground" : "border-edge text-ink hover:border-ink hover:bg-sunk")}
            >
              <span aria-hidden className="mr-0.5 hidden text-xs opacity-70 sm:mr-1 sm:inline">{i + 1}</span>{b.title}
            </button>
          ))}
        </div>
        <ol className="max-lg:hidden">{BEATS.map((_, i) => <Caption key={i} i={i} active={i === picked} v={v} events={events} step={ends[i]} onPick={() => setPicked(i)} />)}</ol>
        <div className="lg:hidden" role="tabpanel" id="explainer-panel-mobile" aria-live="polite">
          <p className="max-w-[56ch]">{BEATS[picked].body}</p>
          <p className="mt-2 max-w-[56ch] font-mono text-xs">{facts(picked, v, events, step)}</p>
        </div>
        <div className="lg:col-start-2 lg:row-start-1">{stage}</div>
      </div>
    </section>
  );
}
