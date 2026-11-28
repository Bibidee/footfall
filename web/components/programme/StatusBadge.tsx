import type { ProgrammeSummary, Status } from "@/lib/discovery";
import { cn } from "@/lib/utils";

const TEXT: Record<Status, string> = { upcoming: "Upcoming", active: "Active", concluded: "Concluded" };

/** Where a programme is in its window, as an LED and a word. Orange is what is happening now. */
export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-semibold", className)} data-status={status}>
      <span aria-hidden className={cn("led", status === "active" && "motion-safe:animate-led-breathe")} data-kind={status === "active" ? undefined : "off"} />
      {TEXT[status]}
    </span>
  );
}

/** What is still open after the end: reward that can be claimed, reward that can be refunded, or nothing (settled). */
export function settlementNote(s: Pick<ProgrammeSummary, "tiers" | "end">, now: number): string | undefined {
  if (now < s.end) return undefined;
  const earned = s.tiers.filter((t) => t === 1).length;
  const unmet = s.tiers.filter((t) => t === 0).length;
  if (earned && unmet) return "Reward to claim, refund open";
  if (earned) return "Reward to claim";
  if (unmet) return "Refund open";
  return "Settled";
}
