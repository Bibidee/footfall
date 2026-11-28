"use client";
import { useEffect, useState, type RefObject } from "react";
import { Mark } from "@/components/brand/Mark";
import { TOKEN_SYMBOL } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtToken } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The programme's score, kept on screen once the page header has scrolled away: activated wallets and where the money is.
 * It repeats figures that are in the header, so it is hidden from assistive technology and holds nothing to click.
 */
export function ScoreStrip({ v, watch, className }: { v: ProgramView; watch: RefObject<HTMLElement | null>; /** Extra classes for the fixed bar, for example an offset that clears a sidebar. */ className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = watch.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.bottom < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);
  const e = v.escrow;
  const money = [
    { key: "paid", label: "paid to builder", value: e.claimed, swatch: "bg-hivis" },
    { key: "earned", label: "earned, unclaimed", value: e.earned, swatch: "bg-hivis border-dashed" },
    { key: "locked", label: "locked", value: e.locked, swatch: "hatch bg-white" },
    { key: "returned", label: "refunded to funder", value: e.refunded, swatch: "bg-paper border-dashed" },
  ].filter((m) => m.value > 0n);
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-30 border-b border-rule bg-white/95 shadow-[0_10px_24px_-18px_rgba(40,30,10,0.35)] backdrop-blur transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none",
        show ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0",
        className,
      )}
    >
      <div className="mx-auto flex max-w-[80rem] flex-wrap items-center gap-x-6 gap-y-1 px-[max(1rem,env(safe-area-inset-left))] py-2 sm:px-6 lg:px-10">
        <span className="heading text-xl">Programme #{v.id.toString()}</span>
        <span className="flex items-center gap-2 text-sm">
          <Mark kind="activated" className="mx-[3px] size-4" />
          <b className="heading text-xl tnum">{v.program.activatedCount} of {v.program.rosterSize}</b> activated
        </span>
        {money.map((m) => (
          <span key={m.key} className="flex items-center gap-2 text-sm">
            <span className={cn("inline-block h-3 w-4 rounded-[4px] border border-ink", m.swatch)} />
            <b className="heading text-xl tnum">{fmtToken(m.value)}</b> {TOKEN_SYMBOL} {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}
