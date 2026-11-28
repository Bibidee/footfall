"use client";
import { Input } from "@/components/ui/input";
import { ExposurePanel } from "@/components/programme/ExposurePanel";
import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtAmount, fmtToken } from "@/lib/format";
import type { Draft, Milestones } from "@/lib/wizard";
import { Field } from "./Field";

export function StageMilestones({ draft, m, rosterSize, showErrors, onChange }: {
  draft: Draft; m: Milestones; rosterSize: number; showErrors: boolean; onChange: (patch: Partial<Draft>) => void;
}) {
  const err = (key: keyof Milestones["fieldErrors"], value: string) => (value.trim() !== "" || showErrors ? m.fieldErrors[key] : undefined);
  const total = (m.r1 ?? 0n) + (m.r2 ?? 0n);
  const tiers = [
    { n: 1, tk: "t1", ak: "a1", t: draft.t1, a: draft.a1, th: m.t1, r: m.r1 },
    { n: 2, tk: "t2", ak: "a2", t: draft.t2, a: draft.a2, th: m.t2, r: m.r2 },
  ] as const;
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="tiers" className="flex flex-col gap-4">
        <div>
          <h3 id="tiers" className="heading text-3xl">Two reward milestones</h3>
          <p className="mt-2 max-w-[68ch] text-mid">
            The builder earns tier 1 when enough wallets are activated, and tier 2 when more are. Rewards add up: reaching tier 2 releases both. Each threshold is a count of activated wallets out of the cohort of <b className="tnum text-ink">{rosterSize}</b>.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {tiers.map((t) => {
            const eT = err(t.tk, t.t), eA = err(t.ak, t.a);
            return (
              <div key={t.n} className="plate flex flex-col gap-4 rounded-xl p-5" data-tier-card={t.n}>
                <div className="flex items-baseline justify-between gap-3">
                  <h4 className="heading text-2xl">Tier {t.n}</h4>
                  {t.th !== undefined && rosterSize > 0 && <span className="tnum text-sm text-mid">{Math.round((t.th / rosterSize) * 100)}% of the cohort</span>}
                </div>
                <Field id={`t${t.n}`} label="Activated wallets required" error={eT}>
                  <Input id={`t${t.n}`} name={`tier${t.n}-threshold`} autoComplete="off" inputMode="numeric" className="tnum" value={t.t} onChange={(e) => onChange({ [t.tk]: e.target.value } as Partial<Draft>)} aria-invalid={!!eT} aria-describedby={`t${t.n}-msg`} data-testid={`t${t.n}`} />
                </Field>
                <Field id={`a${t.n}`} label={`Reward (${TOKEN_SYMBOL})`} error={eA}>
                  <Input id={`a${t.n}`} name={`tier${t.n}-reward`} autoComplete="off" inputMode="decimal" className="tnum" value={t.a} onChange={(e) => onChange({ [t.ak]: e.target.value } as Partial<Draft>)} aria-invalid={!!eA} aria-describedby={`a${t.n}-msg`} data-testid={`a${t.n}`} />
                </Field>
              </div>
            );
          })}
        </div>
        <div className="lcd flex flex-wrap items-baseline justify-between gap-3 px-5 py-4" data-total-funding>
          <span className="silk text-lcd-mid">Total committed funding</span>
          <span className="font-display text-5xl leading-none font-extrabold tabular-nums text-white">{fmtToken(total)} <span className="font-mono text-sm font-medium text-lcd-soft">{TOKEN_SYMBOL}</span></span>
        </div>
        {m.terms && (
          <p className="text-sm text-mid">
            Funding {fmtAmount(m.terms.amount1)} + {fmtAmount(m.terms.amount2)} goes into escrow when you create the programme. If a tier is not earned by the end, it can be refunded to you; if it is earned, only the builder can claim it.
          </p>
        )}
      </section>

      <section aria-labelledby="exposure" className="flex flex-col gap-3">
        <div>
          <h3 id="exposure" className="heading text-3xl">What the terms expose</h3>
          <p className="mt-2 max-w-[68ch] text-mid">Each tier&apos;s reward against the payment volume that unlocks it, worked out exactly. Check it before you move on: it is the main thing a builder could be tempted to game.</p>
        </div>
        {m.terms && m.exposure ? <ExposurePanel terms={m.terms} exposure={m.exposure} rosterSize={rosterSize} /> : <div className="plate rounded-xl p-5 text-sm text-mid" data-exposure-empty>Complete the thresholds, the rewards and the minimum invoice to see the exposure.</div>}
      </section>
    </div>
  );
}
