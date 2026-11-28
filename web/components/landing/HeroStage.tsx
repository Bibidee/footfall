"use client";
import Link from "next/link";
import { ArrowRight, RotateCcw, SkipForward } from "lucide-react";
import { useMemo, useRef } from "react";
import { useFeatured } from "@/components/landing/FeaturedProvider";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { CountRoll } from "@/components/ledger/CountRoll";
import { Stage } from "@/components/stage/Stage";
import { useReplay, useSeen } from "@/components/stage/useReplay";
import { Button } from "@/components/ui/button";
import { ErrorPanel, Note } from "@/components/ui/states";
import { FEATURED_PROGRAM_ID, chain } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtDuration } from "@/lib/format";
import { buildReplay, scheduleMs, stateAt } from "@/lib/replay";

const WORD = ["locked", "earned", "claimed", "refunded"] as const;

export function summary(v: ProgramView) {
  const t = v.program.terms;
  const tier = (n: 1 | 2, amt: bigint, s: number) => `tier ${n} ${WORD[s]} (${fmtAmount(amt)})`;
  const first = `${v.program.activatedCount} of ${v.program.rosterSize} enrolled wallets activated`;
  return `${first}. ${tier(1, t.amount1, v.tiers[0]).replace(/^t/, "T")}, ${tier(2, t.amount2, v.tiers[1])}.`;
}

/** Same footprint as the live stage, so nothing moves when the chain answers. */
export function StageSkeleton() {
  return (
    <div className="border-2 border-ink bg-paper" aria-busy="true" aria-label="Reading the programme from the chain">
      <div className="h-[5.25rem] border-b-2 border-ink" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex h-[5.4rem] items-center gap-4 border-b border-rule px-4 last:border-b-0">
          <span className="size-5 border-[1.5px] border-rule" />
          <span className="h-3 w-28 rounded-sm bg-rule/70 motion-safe:animate-pulse-slow" style={{ animationDelay: `${i * 120}ms` }} />
          <span className="h-px flex-1 bg-rule" />
        </div>
      ))}
      <div className="h-[9.5rem] border-t-2 border-ink bg-sunk" />
    </div>
  );
}

/** The landing page's proof: the featured programme, read from the chain, replaying its recorded history. Nothing here is typed in. */
export function HeroStage() {
  const p = useFeatured();
  const root = useRef<HTMLElement>(null);
  const seen = useSeen(root, 0.25);
  const view = p.status === "ready" ? p.view : undefined;
  const events = useMemo(() => (view ? buildReplay(view) : []), [view]);
  const times = useMemo(() => events.map((e) => e.at), [events]);
  const delays = useMemo(() => (view ? scheduleMs(view, events) : []), [view, events]);
  const r = useReplay({ times, delays, armed: seen && !!view });
  const shown = useMemo(() => (view ? stateAt(view, events, r.step) : undefined), [view, events, r.step]);
  const extraRows = view ? Math.max(0, view.timelines.length - 5) : 0;

  return (
    <section ref={root} aria-labelledby="live-heading" className="flex min-w-0 flex-col gap-4" data-replay={r.status}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id="live-heading" className="heading text-3xl md:text-4xl">Programme #{FEATURED_PROGRAM_ID} on {chain.name}</h2>
          {view && <div className="mt-1.5"><ReadStamp fetchedAt={view.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} /></div>}
        </div>
        {view && shown && (
          <p className="heading flex items-baseline gap-2 text-5xl md:text-6xl" aria-hidden>
            <CountRoll value={shown.activated.size} />
            <span className="text-3xl text-mid md:text-4xl">of {view.program.rosterSize}</span>
            <span className="font-sans text-sm font-medium text-mid">activated</span>
          </p>
        )}
      </div>

      {p.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
      {p.status === "loading" && <StageSkeleton />}
      {p.status === "error" && <ErrorPanel title="Could not read the programme" onRetry={p.refresh}>{p.message}</ErrorPanel>}
      {view && (
        <>
          <p className="sr-only">{summary(view)}</p>
          <Stage v={view} events={events} step={r.step} playhead={r.playhead} playing={r.playing} playMs={r.playMs} maxRows={5} />
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="max-w-[58ch] text-sm text-mid">
              Replayed from the transactions the chain recorded; quiet stretches are fast-forwarded.
              {extraRows > 0 && <> {extraRows} more enrolled wallet{extraRows > 1 ? "s are" : " is"} on the full dashboard.</>}
            </p>
            <div className="flex flex-wrap gap-2">
              {/* One control that is first a way to stop the animation (skip to the end) and then a way to watch it again; hidden, not removed, when neither applies, so nothing moves */}
              <Button
                variant="quiet" size="sm"
                onClick={r.playing ? r.skip : r.replay}
                disabled={!r.playing && !r.canReplay}
                className={r.playing || r.canReplay ? undefined : "invisible"}
                aria-hidden={!r.playing && !r.canReplay}
                tabIndex={r.playing || r.canReplay ? 0 : -1}
              >
                {r.playing ? <><SkipForward aria-hidden /> Skip</> : <><RotateCcw aria-hidden /> Replay</>}
              </Button>
              <Button asChild variant="quiet" size="sm">
                <Link href={`/program/${FEATURED_PROGRAM_ID}`}>Open the full dashboard <ArrowRight aria-hidden /></Link>
              </Button>
            </div>
          </div>
          {view.rehearsal && (
            <Note tone="warn">
              <b>Rehearsal.</b> Its repeat interval is {fmtDuration(view.minGap)}, far shorter than a real pilot, and the builder ran it on their own wallets to show
              the mechanism working on mainnet. It is not traction.
            </Note>
          )}
        </>
      )}
    </section>
  );
}
