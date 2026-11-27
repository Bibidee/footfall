import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtDuration, fmtToken, short, fmtAmount } from "@/lib/format";

type Policy = {
  builder?: string; roster: number; threshold1: number; reward1: bigint; threshold2: number; reward2: bigint;
  minAmount: bigint; gapSeconds: number;
};

/** The whole agreement as one sentence. Used while creating (live preview) and on the dashboard (fixed policy). */
export function PolicySentence({ p }: { p: Policy }) {
  const b = (x: React.ReactNode) => <b className="font-semibold text-ink">{x}</b>;
  return (
    <p className="leading-relaxed text-mid">
      {p.builder ? <span className="font-mono text-[0.8125rem] text-ink">{short(p.builder)}</span> : "The builder"} is paid{" "}
      {b(`${fmtAmount(p.reward1)}`)} when {b(p.threshold1 || "…")} of the {b(p.roster || "…")} enrolled wallets are activated, and{" "}
      {b(`${fmtAmount(p.reward2)}`)} when {b(p.threshold2 || "…")} are. A wallet activates when two invoices it created are paid in {TOKEN_SYMBOL}, each of at
      least {b(`${fmtAmount(p.minAmount)}`)}, the second at least {b(p.gapSeconds > 0 ? fmtDuration(p.gapSeconds) : "…")} after the first,
      both inside the programme window. Tiers that are not earned go back to the funder after the end.
    </p>
  );
}
