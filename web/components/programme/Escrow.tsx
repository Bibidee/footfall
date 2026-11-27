import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtToken, fmtAmount } from "@/lib/format";
import type { ProgramView } from "@/lib/data";

/** The deposit, divided into what has been paid, what is earned, what is still locked and what came back. */
export function EscrowBar({ v }: { v: ProgramView }) {
  const e = v.escrow;
  const total = Number(e.deposited) || 1;
  const parts = [
    { key: "claimed", label: "Paid to builder", value: e.claimed, cls: "bg-ink" },
    { key: "earned", label: "Earned, unclaimed", value: e.earned, cls: "bg-hivis border-y border-ink" },
    { key: "locked", label: "Locked", value: e.locked, cls: "hatch border-y border-ink bg-paper" },
    { key: "refunded", label: "Refunded to funder", value: e.refunded, cls: "border-y border-dashed border-mid bg-sunk" },
  ];
  return (
    <figure>
      <div role="img" aria-label={`Deposit ${fmtAmount(e.deposited)}: ${parts.map((p) => `${p.label} ${fmtToken(p.value)}`).join(", ")}`} className="flex h-5 w-full border-x border-ink">
        {parts.map((p) => p.value > 0n && (
          <span key={p.key} className={p.cls} style={{ width: `${(Number(p.value) / total) * 100}%` }} />
        ))}
      </div>
      <figcaption className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
        {parts.map((p) => (
          <div key={p.key} className="flex items-start gap-2.5">
            <span aria-hidden className={`mt-1 inline-block h-3 w-4 shrink-0 ${p.cls} ${p.key === "claimed" ? "" : "border-x border-ink"}`} />
            <div>
              <div className="text-mid">{p.label}</div>
              <div className="heading text-2xl tnum">{fmtToken(p.value)} <span className="font-sans text-xs font-normal text-mid">{TOKEN_SYMBOL}</span></div>
            </div>
          </div>
        ))}
      </figcaption>
    </figure>
  );
}
