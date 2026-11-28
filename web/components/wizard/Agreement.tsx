"use client";
import { PolicySentence } from "@/components/programme/PolicySentence";
import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtAmount, fmtToken } from "@/lib/format";
import { PRESETS, type Draft, type Evaluation } from "@/lib/wizard";

const when = (sec?: number) => (sec === undefined ? "…" : new Date(sec * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));

/** The agreement so far, as it will read once funded: one sentence, the deposit, and the facts a funder checks last. Updates as every field changes. */
export function Agreement({ draft, ev }: { draft: Draft; ev: Evaluation }) {
  const m = ev.milestones;
  const c = ev.conditions;
  const total = (m.r1 ?? 0n) + (m.r2 ?? 0n);
  const preset = PRESETS.find((p) => p.id === draft.preset);
  return (
    <aside aria-label="The agreement so far" className="flex flex-col gap-4 plate rounded-xl p-5 lg:sticky lg:top-6 lg:self-start" data-agreement>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="heading text-2xl">The agreement</h2>
        <span className="silk">{preset ? preset.title : "Custom"}</span>
      </div>
      <PolicySentence p={{
        builder: ev.builder.status === "ok" ? ev.builder.address : undefined,
        roster: ev.cohort.ok, threshold1: m.t1 ?? 0, reward1: m.r1 ?? 0n, threshold2: m.t2 ?? 0, reward2: m.r2 ?? 0n,
        minAmount: c.minAmount ?? 0n, gapSeconds: c.gapSeconds ?? 0,
      }} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-rule pt-3 text-sm">
        <dt className="text-mid">Starts</dt><dd className="text-right">{when(c.startSec)}</dd>
        <dt className="text-mid">Ends</dt><dd className="text-right">{when(c.endSec)}</dd>
        <dt className="text-mid">Cohort</dt><dd className="text-right tnum">{ev.cohort.ok} wallet{ev.cohort.ok === 1 ? "" : "s"}</dd>
        <dt className="text-mid">Minimum invoice</dt><dd className="text-right tnum">{c.minAmount !== undefined ? fmtAmount(c.minAmount) : "…"}</dd>
      </dl>
      <div className="lcd flex items-baseline justify-between gap-3 px-4 py-3">
        <span className="silk text-lcd-mid">Deposit</span>
        <span className="font-display text-4xl leading-none font-extrabold tabular-nums text-white">{fmtToken(total)} <span className="font-mono text-xs font-medium text-lcd-soft">{TOKEN_SYMBOL}</span></span>
      </div>
      <p className="text-xs text-mid">The whole grant leaves your wallet when you fund. What a tier does not earn comes back to you after the end.</p>
    </aside>
  );
}
