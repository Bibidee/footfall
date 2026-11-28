"use client";
import { Fragment, type ReactElement, type ReactNode } from "react";
import { fractionOf, gateFor, padCenter, type Led } from "@/lib/sequencer";
import { cn } from "@/lib/utils";

/**
 * One wallet's track: the programme window cut into `n` steps, a pad for each, the payments that fall on it as LEDs, and the repeat
 * interval drawn as a dashed cable from the first counted payment to the moment a repeat starts to count. The landing page's
 * instrument and the programme ledger both draw their tracks with this, so a payment looks the same wherever it appears.
 * Decorative: the parent says in words what the track shows.
 */
export function PadStrip({
  leds, n, start, end, gap, padClass = "h-11 md:h-14", ledStep = "1.1rem", playhead, wrapLed, delayOf, under, over, className,
}: {
  /** The payments to light, already limited to the ones that should be visible. */
  leds: readonly Led[];
  n: number; start: number; end: number;
  /** The repeat interval in force, in seconds. */
  gap: number;
  padClass?: string;
  /** Vertical distance between LEDs that share a pad. */
  ledStep?: string;
  /** Where the replay line is, as a percentage of the track, whether it is showing, and how long it takes to travel. */
  playhead?: { pct: number; on: boolean; ms: number };
  /** Wraps an LED (for example in a tooltip). Kept out of this file so the landing page does not load the tooltip library. */
  wrapLed?: (led: Led, node: ReactElement) => ReactNode;
  /** Extra delay before an LED lands (for a staggered entrance). */
  delayOf?: (led: Led) => number;
  /** Drawn behind the pads (bands) and in front of them (lines, counts). */
  under?: ReactNode;
  over?: ReactNode;
  className?: string;
}) {
  const gate = gateFor(leds, gap);
  const first = leds.find((l) => l.kind === "first");
  const x1 = first ? padCenter(first.step, n) : undefined;
  const gateFrac = gate ? fractionOf(gate.to, start, end) : undefined;
  const showCable = x1 !== undefined && gateFrac !== undefined && gateFrac > x1;
  return (
    <div className={cn("relative", className)}>
      {under}
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {Array.from({ length: n }, (_, s) => {
          const here = leds.filter((l) => l.step === s);
          const on = here.some((l) => l.kind !== "extra") ? "true" : here.length ? "dim" : "false";
          return (
            <div key={s} className="px-[1.5px] md:px-[3px]">
              <div className={cn("seq-pad relative", padClass)} data-on={on}>
                {here.slice(0, 3).map((l, i) => {
                  const led = (
                    <span
                      key={`${l.invoiceId}-${l.kind}`}
                      data-led={l.kind}
                      className="seq-led motion-safe:animate-led-pop"
                      data-kind={l.kind}
                      style={{ top: `calc(0.5rem + ${i} * ${ledStep})`, animationDelay: delayOf ? `${delayOf(l)}ms` : undefined }}
                    />
                  );
                  return wrapLed ? <Fragment key={`${l.invoiceId}-${l.kind}`}>{wrapLed(l, led)}</Fragment> : led;
                })}
              </div>
            </div>
          );
        })}
      </div>
      {x1 !== undefined && gateFrac !== undefined && (
        <>
          <span
            aria-hidden
            className={cn("interval pointer-events-none absolute top-[0.78125rem] h-0.5 origin-left transition-[left,width,transform] duration-500 ease-out motion-reduce:transition-none", showCable ? "scale-x-100" : "scale-x-0")}
            style={{ left: `${x1 * 100}%`, width: `${Math.max(0, gateFrac - x1) * 100}%` }}
          />
          <span
            aria-hidden
            className={cn("pointer-events-none absolute top-[0.375rem] h-[0.9375rem] w-0.5 -translate-x-1/2 rounded-full bg-ink transition-[left,opacity] duration-500 ease-out motion-reduce:transition-none", showCable ? "opacity-100" : "opacity-0")}
            style={{ left: `${gateFrac * 100}%` }}
          />
        </>
      )}
      {over}
      {playhead && (
        <span
          aria-hidden
          className={cn("seq-playhead pointer-events-none absolute -inset-y-1.5 w-0.5 -translate-x-1/2 rounded-full transition-[left,opacity] ease-linear motion-reduce:transition-none", playhead.on ? "opacity-100" : "opacity-0")}
          style={{ left: `${playhead.pct}%`, transitionDuration: `${playhead.on ? playhead.ms : 0}ms, 200ms` }}
        />
      )}
    </div>
  );
}
