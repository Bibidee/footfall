"use client";
import { TOKEN_SYMBOL } from "@/lib/config";
import { analyse, nextAction } from "@/lib/analytics";
import { chainNowOf, type ProgramView } from "@/lib/data";
import { fmtSpan, fmtStamp, fmtToken } from "@/lib/format";
import { statusOf } from "@/lib/discovery";
import { useWallet } from "@/lib/wallet";
import { StatusBadge } from "@/components/programme/StatusBadge";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

function Cell({ label, value, unit, note, tone, className }: { label: string; value: string; unit?: string; note?: string; tone?: "earned"; className?: string }) {
  return (
    <div className={cn("lcd flex min-w-0 flex-col justify-between gap-2 px-4 py-3.5", className)}>
      <span className="silk text-lcd-mid">{label}</span>
      <span className="min-w-0">
        <span className={cn("font-display block truncate text-[2.25rem] leading-none font-extrabold tabular-nums", tone === "earned" ? "text-hivis" : "text-white")}>
          {value}
          {unit && <span className="ml-1.5 font-mono text-xs font-medium text-lcd-soft">{unit}</span>}
        </span>
        {note && <span className="mt-1.5 block text-xs text-lcd-soft">{note}</span>}
      </span>
    </div>
  );
}

/**
 * What a funder, a builder or a reviewer wants first, on one panel: the programme's status, activation, the whole deposit and where each part
 * of it is, the time left, and the one thing that can be done now. Every figure is contract state (exact), not an estimate.
 */
export function Scoreboard({ v }: { v: ProgramView }) {
  const w = useWallet();
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 10_000); return () => clearInterval(id); }, []);
  const now = chainNowOf(v);
  const a = analyse(v, now);
  const next = nextAction(v, now, w.account);
  const status = statusOf({ start: v.start, end: v.end }, now);
  const e = v.escrow;
  const timeLeft = now < v.start ? { value: fmtSpan(v.start - now), note: `until it opens, ${fmtStamp(v.start)}` } : now < v.end ? { value: fmtSpan(v.end - now), note: `left, closes ${fmtStamp(v.end)}` } : { value: "Ended", note: fmtStamp(v.end) };
  return (
    <section aria-label="Programme summary" className="flex flex-col gap-3" data-scoreboard>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="lcd col-span-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3.5 lg:col-span-1 lg:flex-col lg:items-start lg:justify-between" data-cell="status">
          <span className="silk text-lcd-mid">Status</span>
          <StatusBadge status={status} className="text-white [&_.led[data-kind=off]]:bg-lcd-mid" />
        </div>
        <Cell label="Activated" value={`${v.program.activatedCount} of ${v.program.rosterSize}`} note={`${a.by["activation-rate"].value ?? "0%"} of the cohort`} />
        <Cell label="Total grant" value={fmtToken(e.deposited)} unit={TOKEN_SYMBOL} note="committed in escrow" />
        <Cell label="Earned, unclaimed" value={fmtToken(e.earned)} unit={TOKEN_SYMBOL} tone={e.earned > 0n ? "earned" : undefined} note={e.earned > 0n ? "the builder can claim it" : "nothing waiting"} />
        <Cell label="Claimed" value={fmtToken(e.claimed)} unit={TOKEN_SYMBOL} note="paid to the builder" />
        <Cell label="Locked" value={fmtToken(e.locked)} unit={TOKEN_SYMBOL} note="not yet earned" />
        <Cell label="Refunded" value={fmtToken(e.refunded)} unit={TOKEN_SYMBOL} note="returned to the funder" />
        <Cell label={now < v.start ? "Opens in" : now < v.end ? "Time remaining" : "Completed"} value={timeLeft.value} note={timeLeft.note} />
      </div>
      <div className="plate flex flex-wrap items-start gap-x-5 gap-y-2 rounded-xl px-5 py-4" data-next-action={next.kind}>
        <span className="silk flex items-center gap-2 pt-1"><span aria-hidden className="led" data-kind={next.kind === "settled" ? "go" : undefined} />Next</span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold leading-snug">{next.headline}</p>
          {next.detail && <p className="mt-0.5 text-sm text-mid">{next.detail}</p>}
        </div>
      </div>
    </section>
  );
}
