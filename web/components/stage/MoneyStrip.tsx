import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtToken } from "@/lib/format";
import type { Money } from "@/lib/replay";
import { cn } from "@/lib/utils";

const PARTS = [
  { key: "paid", label: "Paid to builder", cls: "bg-hivis shadow-raised", swatch: "bg-hivis" },
  { key: "earned", label: "Earned, unclaimed", cls: "bg-hivis/55 outline-2 -outline-offset-2 outline-dashed outline-ink", swatch: "bg-hivis/55 border-dashed" },
  { key: "locked", label: "Locked", cls: "hatch-soft bg-white/70", swatch: "hatch bg-white" },
  { key: "returned", label: "Refunded to funder", cls: "bg-paper outline-2 -outline-offset-2 outline-dashed outline-edge", swatch: "bg-paper border-dashed" },
] as const;

/** What the strip says in words: the deposit and where each part of it is. Shared by every drawing of the deposit. */
export const depositLabel = (money: Money) =>
  `Deposit ${fmtToken(money.deposited)} ${TOKEN_SYMBOL}: ${PARTS.map((p) => `${p.label} ${fmtToken(money[p.key])}`).join(", ")}`;

/**
 * The deposit, divided into what has been paid to the builder, what is earned and waiting to be claimed, what is still locked
 * and what went back to the funder. Yellow is money the builder has earned. It sits in a well, like the sequencer's displays; segment
 * widths animate, so as a programme resolves the hatched deposit visibly turns into paid and returned money.
 */
export function MoneyStrip({
  money, size = "md", legend = "amounts", className,
}: { money: Money; size?: "lg" | "md"; legend?: "amounts" | "keys"; className?: string }) {
  const total = Number(money.deposited) || 1;
  const empty = money.deposited === 0n;
  const label = depositLabel(money);
  return (
    <figure className={className}>
      <div
        role="img"
        aria-label={label}
        className={cn("well flex w-full gap-1 overflow-hidden rounded-xl p-1.5", size === "lg" ? "h-24 md:h-28" : "h-14")}
      >
        {!empty && PARTS.map((p) => {
          const value = money[p.key];
          const pct = (Number(value) / total) * 100;
          return (
            <div
              key={p.key}
              aria-hidden
              className={cn(
                "relative min-w-0 overflow-hidden rounded-lg whitespace-nowrap transition-[flex-basis] duration-700 ease-out motion-reduce:transition-none",
                pct === 0 && "hidden",
                p.cls,
              )}
              style={{ flex: `0 1 ${pct}%` }}
            >
              {size === "lg" && pct > 14 && (
                // A narrow segment on a phone keeps its figure and drops the unit and the name (the legend below carries both) instead of cutting them off
                <span className={cn("absolute inset-0 flex flex-col justify-center md:px-4", pct < 32 ? "px-2" : "px-3")}>
                  <span className={cn("heading tnum w-fit leading-none md:text-5xl", pct < 32 ? "text-3xl" : "text-4xl", p.key === "locked" && "rounded bg-white px-1.5 py-0.5")}>
                    {fmtToken(value)}
                    <span className={cn("ml-1.5 font-sans text-xs font-medium", pct < 32 && "max-md:hidden")}>{TOKEN_SYMBOL}</span>
                  </span>
                  <span className={cn("mt-1 w-fit text-xs font-medium md:text-sm", pct < 32 && "max-md:hidden", p.key === "locked" && "rounded bg-white px-1.5")}>{p.label}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <figcaption className={cn("mt-3 grid gap-x-6 gap-y-2 text-sm", legend === "amounts" ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2 sm:flex sm:flex-wrap")}>
        {PARTS.map((p) => (
          <div key={p.key} className="flex items-start gap-2.5">
            <span aria-hidden className={cn("mt-1 inline-block h-3 w-4 shrink-0 rounded-[4px] border border-ink", p.swatch)} />
            <div>
              <div className="text-mid">{p.label}</div>
              {legend === "amounts" && (
                <div className="heading text-2xl tnum">{fmtToken(money[p.key])} <span className="font-sans text-xs font-normal text-mid">{TOKEN_SYMBOL}</span></div>
              )}
            </div>
          </div>
        ))}
      </figcaption>
    </figure>
  );
}
