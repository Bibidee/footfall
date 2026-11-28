"use client";
import Link from "next/link";
import { ArrowRight, Play, RotateCcw, SkipForward } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useFeatured } from "@/components/landing/FeaturedProvider";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { RoundButton } from "@/components/sequencer/RoundButton";
import { Sequencer, SequencerSkeleton, type Pick } from "@/components/sequencer/Sequencer";
import { useReplay, useSeen } from "@/components/stage/useReplay";
import { Button } from "@/components/ui/button";
import { ErrorPanel, Note } from "@/components/ui/states";
import { FEATURED_PROGRAM_ID, chain } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtDuration } from "@/lib/format";
import { buildReplay, scheduleMs } from "@/lib/replay";

const WORD = ["locked", "earned", "claimed", "refunded"] as const;

export function summary(v: ProgramView) {
  const t = v.program.terms;
  const tier = (n: 1 | 2, amt: bigint, s: number) => `tier ${n} ${WORD[s]} (${fmtAmount(amt)})`;
  const first = `${v.program.activatedCount} of ${v.program.rosterSize} enrolled wallets activated`;
  return `${first}. ${tier(1, t.amount1, v.tiers[0]).replace(/^t/, "T")}, ${tier(2, t.amount2, v.tiers[1])}.`;
}

/**
 * The landing page's proof: the featured programme, read from the chain, replaying its recorded history on an instrument whose two
 * knobs ask what the same payments would have done under another policy. Nothing here is typed in.
 */
export function HeroStage() {
  const p = useFeatured();
  const root = useRef<HTMLElement>(null);
  const seen = useSeen(root, 0.25);
  const view = p.status === "ready" ? p.view : undefined;
  const events = useMemo(() => (view ? buildReplay(view) : []), [view]);
  const times = useMemo(() => events.map((e) => e.at), [events]);
  const delays = useMemo(() => (view ? scheduleMs(view, events) : []), [view, events]);
  const r = useReplay({ times, delays, armed: seen && !!view });
  const [pick, setPick] = useState<Pick>({});
  const turned = pick.gap !== undefined || pick.amount !== undefined;
  const extraRows = view ? Math.max(0, view.timelines.length - 5) : 0;

  // Turning a knob stops the replay (the answer to "what if" is the finished programme under the new rules); Replay puts the real policy back.
  const onPick = (next: Pick) => { if (r.playing) r.skip(); setPick(next); };
  const replay = () => { setPick({}); r.replay(); };
  const motion = r.canReplay || r.playing;

  const transport = (
    <>
      <RoundButton label="Reset the knobs to the real policy" onClick={() => setPick({})} disabled={!turned}><RotateCcw aria-hidden /></RoundButton>
      {motion && (
        <>
          <RoundButton label="Replay" lit onClick={replay} disabled={r.playing}><Play aria-hidden fill="currentColor" /></RoundButton>
          <RoundButton label="Skip" onClick={r.skip} disabled={!r.playing}><SkipForward aria-hidden /></RoundButton>
        </>
      )}
    </>
  );

  return (
    <section ref={root} aria-labelledby="live-heading" className="flex min-w-0 flex-col gap-5" data-replay={r.status}>
      <h2 id="live-heading" className="sr-only">Programme #{FEATURED_PROGRAM_ID} on {chain.name}, read from the chain</h2>

      {p.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
      {p.status === "loading" && <SequencerSkeleton />}
      {p.status === "error" && <ErrorPanel title="Could not read the programme" onRetry={p.refresh}>{p.message}</ErrorPanel>}
      {view && (
        <>
          <p className="sr-only">{summary(view)}</p>
          <Sequencer
            v={view} events={events} step={r.step} playhead={r.playhead} playing={r.playing} playMs={r.playMs} maxRows={5}
            knobs={{ pick, onPick }} transport={transport} className="motion-safe:animate-device-in"
          />
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex max-w-[60ch] flex-col gap-1 text-sm text-mid">
              <p>
                Replayed from the transactions the chain recorded; quiet stretches are fast-forwarded. Turn a knob to ask what the same payments would have done under another policy.
                {extraRows > 0 && <> {extraRows} more enrolled wallet{extraRows > 1 ? "s are" : " is"} on the full dashboard.</>}
              </p>
              <ReadStamp fetchedAt={view.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} />
            </div>
            <Button asChild variant="quiet" size="sm">
              <Link href={`/program/${FEATURED_PROGRAM_ID}`}>Open the full dashboard <ArrowRight aria-hidden /></Link>
            </Button>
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
