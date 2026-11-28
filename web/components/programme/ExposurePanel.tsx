import { Note } from "@/components/ui/states";
import { TOKEN_SYMBOL } from "@/lib/config";
import { REIMBURSEMENT_STEPS_BPS, sensitivity, warnings, type Exposure, type Ratio, type Terms } from "@/lib/economics";
import { fmtAmount, fmtToken } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "2.5 ×", or a dash when there is nothing to divide by. */
const times = (r: Ratio | undefined) => (r ? `${r.text} ×` : "n/a");
const share = (n: bigint, max: bigint) => (max > 0n ? Math.max(2, Math.min(100, Number((n * 10_000n) / max) / 100)) : 0);

type Row = { id: string; title: string; need: string; reward: bigint; volume: bigint; ratio: Ratio | undefined; formula: string };

/**
 * What the reward terms expose, in exact arithmetic. Each row sets a reward against the gross payment volume that releases it. The
 * words are careful on purpose: the volume is a measure of how much payment activity the terms require, not the cost of faking it
 * (merchants and payers can collude, money can be reimbursed or round-tripped, capital is reused). A ratio above 1 means the reward
 * is larger than the payments that unlock it; it is not proof of anything, and a ratio below 1 is not a guarantee.
 */
export function ExposurePanel({ terms, exposure, rosterSize, className }: { terms: Terms; exposure: Exposure; rosterSize: number; className?: string }) {
  if (!exposure.valid) return null;
  const rows: Row[] = [
    { id: "tier1", title: "Tier 1", need: `${terms.threshold1} of ${rosterSize} wallets`, reward: terms.amount1, volume: exposure.g1, ratio: exposure.tier1, formula: "reward ÷ (2 × minimum × wallets)" },
    { id: "cumulative", title: "Tier 2, cumulative", need: `${terms.threshold2} of ${rosterSize} wallets`, reward: terms.amount1 + terms.amount2, volume: exposure.g2, ratio: exposure.cumulative, formula: "(reward 1 + reward 2) ÷ (2 × minimum × wallets)" },
    { id: "marginal", title: "Step from tier 1 to 2", need: `${terms.threshold2 - terms.threshold1} more wallets`, reward: terms.amount2, volume: exposure.gIncremental, ratio: exposure.marginal, formula: "reward 2 ÷ (2 × minimum × extra wallets)" },
  ];
  const max = rows.reduce((m, r) => (r.reward > m ? r.reward : r.volume > m ? r.volume : m), 0n);
  const notes = warnings(terms);

  return (
    <section aria-label="Economic exposure" className={cn("flex flex-col gap-4", className)} data-exposure>
      <div className="grid gap-3 md:grid-cols-3">
        {rows.map((r) => (
          <div key={r.id} className="plate flex flex-col gap-3 rounded-xl p-4" data-exposure-row={r.id}>
            <div>
              <p className="silk">{r.title}</p>
              <p className="mt-1 text-sm text-mid">Needs {r.need}</p>
            </div>
            <div className="flex flex-col gap-1.5 text-sm">
              <div className="flex items-baseline justify-between gap-3"><span className="text-mid">Reward released</span><span className="tnum font-semibold">{fmtAmount(r.reward)}</span></div>
              <span className="h-2.5 rounded-full bg-ink" style={{ width: `${share(r.reward, max)}%` }} aria-hidden />
              <div className="mt-1 flex items-baseline justify-between gap-3"><span className="text-mid">Least gross payments</span><span className="tnum font-semibold">{fmtAmount(r.volume)}</span></div>
              <span className="hatch h-2.5 rounded-full border border-ink bg-white" style={{ width: `${share(r.volume, max)}%` }} aria-hidden />
            </div>
            <p className="tnum heading text-4xl" aria-label={`Reward over payments: ${times(r.ratio)}`}>{times(r.ratio)}</p>
            <p className="text-xs text-mid">{r.formula}. Exactly {fmtToken(r.reward)} ÷ {fmtToken(r.volume)}.</p>
          </div>
        ))}
      </div>

      {notes.length > 0 && (
        <Note tone="warn">
          <p className="font-semibold">What these terms expose</p>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">{notes.map((n) => <li key={n.id}>{n.text}</li>)}</ul>
        </Note>
      )}

      <p className="max-w-[72ch] text-xs text-mid">
        Each activated wallet needs two paid invoices of at least {fmtAmount(terms.minAmount)}, so the least gross payment volume behind a tier is 2 × minimum × wallets.
        This measures how much payment activity the terms ask for, not what it would cost to fake it: merchants and payers can be the same people, payments can be
        reimbursed or sent round in a circle, and the same money can be reused. A ratio under 1 is not a guarantee; a ratio over 1 is not proof of anything. It is a fact about the terms.
      </p>
    </section>
  );
}

/** What the ratios would be if part of the gross volume were reimbursed outside the chain. A hypothesis for the funder to weigh, never a finding. */
export function SensitivityTable({ terms, className }: { terms: Terms; className?: string }) {
  const rows = sensitivity(terms);
  return (
    <div className={cn("flex flex-col gap-2", className)} data-sensitivity>
      <p className="text-sm"><b>If some payments were reimbursed.</b> A hypothetical, not something Footfall has detected: suppose part of the gross volume came back to the payers outside the chain.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-sm">
          <caption className="sr-only">Reward over payments if a share of the gross volume were reimbursed (hypothetical)</caption>
          <thead><tr className="silk"><th scope="col" className="py-2 pr-3 font-semibold">Assumed reimbursed</th><th scope="col" className="py-2 pr-3 font-semibold">Net volume, tier 1</th><th scope="col" className="py-2 pr-3 font-semibold">Tier 1 ratio</th><th scope="col" className="py-2 pr-3 font-semibold">Net volume, tier 2</th><th scope="col" className="py-2 font-semibold">Cumulative ratio</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.bps} className="border-t border-rule">
                <td className="tnum py-2 pr-3">{r.bps / 100}%</td>
                <td className="tnum py-2 pr-3">{fmtAmount(r.netVolume1)}</td>
                <td className="tnum py-2 pr-3">{times(r.tier1)}</td>
                <td className="tnum py-2 pr-3">{fmtAmount(r.netVolume2)}</td>
                <td className="tnum py-2">{times(r.cumulative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-mid">Steps: {REIMBURSEMENT_STEPS_BPS.map((b) => `${b / 100}%`).join(", ")}. Amounts are in {TOKEN_SYMBOL}.</p>
    </div>
  );
}
