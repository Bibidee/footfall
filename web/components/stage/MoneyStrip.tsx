import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtToken } from "@/lib/format";
import type { Money } from "@/lib/replay";
import { cn } from "@/lib/utils";

const PARTS = [
  { key: "paid", label: "Paid to builder", cls: "bg-hivis", swatch: "bg-hivis" },
  { key: "earned", label: "Earned, unclaimed", cls: "bg-hivis", swatch: "bg-hivis border-dashed" },
  { key: "locked", label: "Locked", cls: "hatch-soft bg-paper", swatch: "hatch bg-paper" },
  { key: "returned", label: "Refunded to funder", cls: "bg-sunk", swatch: "bg-sunk border-dashed" },
] as const;

/**
 * The deposit, divided into what has been paid to the builder, what is earned and waiting to be claimed, what is still locked
 * and what went back to the funder. Yellow is money the builder has earned. Segment widths animate, so as a programme resolves
 * the hatched deposit visibly turns into paid and returned money.
 */
export function MoneyStrip({
  money, size = "md", legend = "amounts", className,
}: { money: Money; size?: "lg" | "md"; legend?: "amounts" | "keys"; className?: string }) {
  const total = Number(money.deposited) || 1;
  const empty = money.deposited === 0n;
  const label = `Deposit ${fmtToken(money.deposited)} ${TOKEN_SYMBOL}: ${PARTS.map((p) => `${p.label} ${fmtToken(money[p.key])}`).join(", ")}`;
  return (
    <figure className={className}>
      <div
        role="img"
        aria-label={label}
        className={cn("flex w-full overflow-hidden border-2 border-ink bg-paper", size === "lg" ? "h-24 md:h-28" : "h-14")}
      >
        {!empty && PARTS.map((p) => {
          const value = money[p.key];
          const pct = (Number(value) / total) * 100;
          return (
            <div
              key={p.key}
              aria-hidden
              className={cn(
                "relative min-w-0 overflow-hidden whitespace-nowrap border-l-2 border-ink transition-[flex-basis] duration-700 ease-out first:border-l-0 motion-reduce:transition-none",
                p.cls,
              )}
              style={{ flex: `0 1 ${pct}%` }}
            >
              {p.key === "returned" && pct > 10 && <span className={cn("absolute border-2 border-dashed border-mid", size === "lg" ? "inset-1.5" : "inset-1")} />}
              {size === "lg" && pct > 14 && (
                <span className="absolute inset-0 flex flex-col justify-center px-3 md:px-4">
                  <span className={cn("heading tnum w-fit leading-none", size === "lg" ? "text-4xl md:text-5xl" : "text-2xl", p.key === "locked" && "bg-paper px-1.5 py-0.5")}>
                    {fmtToken(value)}
                    <span className="ml-1.5 font-sans text-xs font-medium">{TOKEN_SYMBOL}</span>
                  </span>
                  <span className={cn("mt-1 w-fit text-xs font-medium md:text-sm", p.key === "locked" && "bg-paper px-1.5")}>{p.label}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <figcaption className={cn("mt-3 grid gap-x-6 gap-y-2 text-sm", legend === "amounts" ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2 sm:flex sm:flex-wrap")}>
        {PARTS.map((p) => (
          <div key={p.key} className="flex items-start gap-2.5">
            <span aria-hidden className={cn("mt-1 inline-block h-3 w-4 shrink-0 border border-ink", p.swatch)} />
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
