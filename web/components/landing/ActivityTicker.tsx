"use client";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { useFeatured } from "@/components/landing/FeaturedProvider";
import { describe } from "@/components/programme/Activity";
import { usePrefersReducedMotion } from "@/components/stage/useReplay";
import { FEATURED_PROGRAM_ID, txUrl } from "@/lib/config";
import type { EventRow } from "@/lib/data";
import { fmtStamp } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Each kind of event keeps the light it has everywhere else: orange payments, ringed jade activations, yellow earned money, dashed what went back. */
function EventMark({ name }: { name: string }) {
  const cls =
    name === "InvoicePaid" ? "bg-led shadow-[0_0_8px_1px_rgba(255,90,31,0.6)]"
    : name === "MerchantActivated" ? "bg-lcd-go shadow-[0_0_0_2px_var(--lcd),0_0_0_3.5px_var(--lcd-go)]"
    : name === "TierEarned" || name === "Claimed" ? "bg-lcd-hi shadow-[0_0_8px_1px_rgba(255,210,63,0.5)]"
    : name === "Refunded" ? "border-2 border-dashed border-lcd-mid"
    : "border border-lcd-mid";
  return <span aria-hidden className={cn("mx-[3px] inline-block size-2.5 shrink-0 rounded-full", cls)} />;
}

function Item({ e }: { e: EventRow }) {
  return (
    <li className="flex shrink-0 items-center gap-3 px-6 py-3 font-mono text-[0.8125rem] whitespace-nowrap text-lcd-soft">
      <EventMark name={e.name} />
      {e.time !== undefined && <time className="text-lcd-mid">{fmtStamp(e.time)}</time>}
      <span>{describe(e)}</span>
      <a className="inline-flex items-center gap-1 underline decoration-led decoration-2 underline-offset-4 hover:decoration-[3px]" href={txUrl(e.tx)} target="_blank" rel="noreferrer">
        Transaction <ArrowUpRight className="size-3.5" aria-hidden /><span className="sr-only"> for {e.name}</span>
      </a>
    </li>
  );
}

/**
 * The featured programme's recorded events, newest first, sliding past on a display. Every item is a real event with a link to its
 * transaction. It can be paused (and stops on hover and focus); with reduced motion it is a list that scrolls by hand.
 */
export function ActivityTicker() {
  const p = useFeatured();
  const reduced = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);
  const events = p.status === "ready" ? p.view.events : undefined;
  const items = useMemo(() => (events ?? []).slice().reverse(), [events]);
  const loading = p.status === "loading" || (p.status === "ready" && p.view.history.status === "loading");
  if (!loading && items.length === 0) return null;
  const label = `Events the chain recorded for programme #${FEATURED_PROGRAM_ID}, newest first`;
  return (
    <section aria-label={label} className="lcd flex min-h-[3.75rem] overflow-hidden" data-ticker>
      {loading ? (
        <p className="flex items-center px-6 font-mono text-[0.8125rem] text-lcd-mid" aria-busy="true">Reading the programme's events…</p>
      ) : (
        <>
          {!reduced && (
            <button
              type="button"
              aria-pressed={paused}
              onClick={() => setPaused((x) => !x)}
              className="flex shrink-0 items-center gap-2 border-r border-white/15 px-5 text-sm font-semibold text-lcd-soft transition-colors duration-[var(--dur-press)] hover:bg-white/10 focus-visible:outline-lcd-soft"
            >
              {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
              <span>{paused ? "Play" : "Pause"}</span><span className="sr-only"> the ticker</span>
            </button>
          )}
          <div
            // `relative`: the screen-reader text inside each item is absolutely positioned. While the track animates, its transform is what contains that text;
            // with reduced motion there is no animation, so without a positioned scroller the hidden text sits at its natural place thousands of pixels to the
            // right and widens the whole page.
            className={cn("ticker-viewport relative min-w-0 flex-1", reduced ? "overflow-x-auto" : "overflow-hidden")}
            {...(reduced ? { tabIndex: 0, role: "region", "aria-label": `${label} (scrollable list)` } : {})}
          >
            <div className="ticker-track flex w-max" data-paused={paused} style={{ "--ticker-dur": `${Math.max(50, items.length * 9)}s` } as CSSProperties}>
              <ul className="flex">{items.map((e) => <Item key={`${e.tx}-${e.logIndex}`} e={e} />)}</ul>
              {!reduced && <ul className="flex" aria-hidden inert>{items.map((e) => <Item key={`${e.tx}-${e.logIndex}`} e={e} />)}</ul>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
