"use client";
import { useEffect, useMemo, useState } from "react";
import { ExposurePanel, SensitivityTable } from "@/components/programme/ExposurePanel";
import { PageHeader } from "@/components/shell/PageHeader";
import { Input } from "@/components/ui/input";
import { Note } from "@/components/ui/states";
import { Field } from "@/components/wizard/Field";
import { TOKEN_SYMBOL } from "@/lib/config";
import { REIMBURSEMENT_STEPS_BPS, exposure, sensitivity, warnings, type Terms } from "@/lib/economics";
import { fmtAmount } from "@/lib/format";
import { parseToken } from "@/lib/format";
import { PRESETS, UINT128_MAX, wholeNumber } from "@/lib/wizard";
import { cn } from "@/lib/utils";

type Fields = { min: string; t1: string; a1: string; t2: string; a2: string; n: string };

const SCENARIOS: { id: string; label: string; blurb: string; f: Fields }[] = [
  { id: "original", label: "Original default", blurb: "The terms the first programmes used: a 0.5 minimum, tier 1 at 2 wallets for 5, tier 2 at 4 wallets for 20.", f: { min: "0.5", t1: "2", a1: "5", t2: "4", a2: "20", n: "5" } },
  ...PRESETS.map((p) => ({ id: p.id, label: p.title, blurb: p.summary, f: { min: p.minAmt, t1: p.t1, a1: p.a1, t2: p.t2, a2: p.a2, n: p.id === "pilot" ? "8" : "3" } })),
];

/** The fields as the address bar carries them, so a scenario can be linked to. Nothing is stored anywhere. */
const toQuery = (f: Fields) => new URLSearchParams(f as unknown as Record<string, string>).toString();
const fromQuery = (q: string): Fields | undefined => {
  const p = new URLSearchParams(q);
  const keys: (keyof Fields)[] = ["min", "t1", "a1", "t2", "a2", "n"];
  if (!keys.every((k) => p.has(k))) return undefined;
  const f = Object.fromEntries(keys.map((k) => [k, (p.get(k) ?? "").slice(0, 24)])) as Fields;
  return f;
};

export default function Simulator() {
  const [f, setF] = useState<Fields>(SCENARIOS[0].f);
  const [bps, setBps] = useState<number>(5000);
  const set = (patch: Partial<Fields>) => setF((x) => ({ ...x, ...patch }));

  useEffect(() => {
    const q = fromQuery(window.location.search);
    if (q) setF(q);
  }, []);
  useEffect(() => {
    try { window.history.replaceState(null, "", `?${toQuery(f)}`); } catch { /* sandboxed frame */ }
  }, [f]);

  const p = useMemo(() => {
    const min = parseToken(f.min), a1 = parseToken(f.a1), a2 = parseToken(f.a2);
    const t1 = wholeNumber(f.t1), t2 = wholeNumber(f.t2), n = wholeNumber(f.n);
    const errors: Partial<Record<keyof Fields, string>> = {};
    if (min === undefined || min === 0n) errors.min = "Enter an amount above zero with at most 6 decimals.";
    else if (min > UINT128_MAX) errors.min = "That is larger than the contract can store.";
    if (!Number.isInteger(t1) || t1 < 1) errors.t1 = "A whole number of wallets, at least 1.";
    if (!Number.isInteger(t2) || t2 < 1) errors.t2 = "A whole number of wallets, at least 1.";
    else if (Number.isInteger(t1) && t2 <= t1) errors.t2 = "Tier 2 needs more wallets than tier 1.";
    if (a1 === undefined || a1 === 0n) errors.a1 = "Above zero, at most 6 decimals.";
    else if (a1 > UINT128_MAX) errors.a1 = "That is larger than the contract can store.";
    if (a2 === undefined || a2 === 0n) errors.a2 = "Above zero, at most 6 decimals.";
    else if (a2 > UINT128_MAX) errors.a2 = "That is larger than the contract can store.";
    if (!Number.isInteger(n) || n < 3 || n > 50) errors.n = "The contract takes 3 to 50 wallets.";
    else if (!errors.t2 && Number.isInteger(t2) && t2 > n) errors.t2 = `Tier 2 needs ${t2} wallets but the cohort has ${n}.`;
    const ok = Object.keys(errors).length === 0;
    const terms: Terms | undefined = ok ? { minAmount: min!, threshold1: t1, amount1: a1!, threshold2: t2, amount2: a2! } : undefined;
    return { errors, terms, n: Number.isInteger(n) ? n : 0 };
  }, [f]);

  const ex = p.terms ? exposure(p.terms) : undefined;
  const warn = p.terms ? warnings(p.terms) : [];
  const assumed = p.terms ? sensitivity(p.terms, [bps])[0] : undefined;
  const field = (k: keyof Fields, label: string, hint?: string, mode: "decimal" | "numeric" = "decimal") => (
    <Field id={`s-${k}`} label={label} hint={hint} error={p.errors[k]}>
      <Input id={`s-${k}`} name={k} inputMode={mode} autoComplete="off" className="tnum" value={f[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<Fields>)} aria-invalid={!!p.errors[k]} aria-describedby={`s-${k}-msg`} data-testid={`sim-${k}`} />
    </Field>
  );

  return (
    <>
      <PageHeader title="Exposure simulator">
        Change the reward terms and see, at once, what they release against the payments that unlock them. It runs in your browser and sends nothing anywhere.
      </PageHeader>

      <div className="grid gap-10 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <p className="silk">Start from</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Scenarios">
              {SCENARIOS.map((s) => (
                <button key={s.id} type="button" onClick={() => setF(s.f)} data-scenario={s.id} title={s.blurb}
                  className={cn("rounded-full border-2 px-4 py-2 text-sm font-semibold transition-[background-color,border-color] duration-[var(--dur-fast)]", JSON.stringify(f) === JSON.stringify(s.f) ? "border-ink bg-ink text-primary-foreground" : "border-edge hover:border-ink hover:bg-sunk")}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="plate flex flex-col gap-5 rounded-xl p-5">
            {field("min", `Minimum invoice (${TOKEN_SYMBOL})`)}
            <div className="grid grid-cols-2 gap-4">{field("t1", "Tier 1 wallets", undefined, "numeric")}{field("a1", `Tier 1 reward`)}</div>
            <div className="grid grid-cols-2 gap-4">{field("t2", "Tier 2 wallets", undefined, "numeric")}{field("a2", `Tier 2 reward`)}</div>
            {field("n", "Cohort size", "How many wallets you would enrol (3 to 50).", "numeric")}
          </div>
          <Note>These are the numbers the contract would be given. A larger sample of programmes, a pilot, and your own judgement belong in the decision; this tool only does the arithmetic.</Note>
        </div>

        <div className="flex min-w-0 flex-col gap-8" aria-live="polite" data-simulator-output>
          {p.terms && ex ? (
            <>
              <div className="lcd flex flex-wrap items-baseline justify-between gap-3 px-5 py-4" data-sim-total>
                <span className="silk text-lcd-mid">Total funding</span>
                <span className="font-display text-5xl leading-none font-extrabold tabular-nums text-white">{fmtAmount(ex.totalFunding)}</span>
              </div>
              <ExposurePanel terms={p.terms} exposure={ex} rosterSize={p.n} />

              <section aria-labelledby="sim-assume" className="flex flex-col gap-3">
                <h2 id="sim-assume" className="heading text-3xl">If some payments were reimbursed</h2>
                <p className="max-w-[66ch] text-sm text-mid"><b className="text-ink">A hypothesis, not a finding.</b> Footfall has detected no reimbursement here. Choose a share of the gross volume to imagine coming back to the payers outside the chain, and see what the rewards are then set against.</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Assumed reimbursed share (hypothetical)">
                  {REIMBURSEMENT_STEPS_BPS.map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={bps === b} onClick={() => setBps(b)} data-assume={b}
                      className={cn("rounded-full border-2 px-4 py-2 text-sm font-semibold tnum", bps === b ? "border-ink bg-ink text-primary-foreground" : "border-edge hover:border-ink hover:bg-sunk")}>{b / 100}% (hypothetical)</button>
                  ))}
                </div>
                {assumed && (
                  <p className="plate rounded-xl p-4 text-sm" data-assumed>
                    If {bps / 100}% of the gross volume were reimbursed (a hypothesis), the volume genuinely at stake would be {fmtAmount(assumed.netVolume1)} for tier 1 and {fmtAmount(assumed.netVolume2)} for tier 2, and the rewards would be {assumed.tier1 ? `${assumed.tier1.text}×` : "unbounded against nothing"} and {assumed.cumulative ? `${assumed.cumulative.text}×` : "unbounded against nothing"} of it.
                  </p>
                )}
                <SensitivityTable terms={p.terms} />
              </section>
              <p className="text-xs text-mid">{warn.length === 0 ? "None of the ratios is above 1. That is a fact about these numbers, not a promise of safety: merchants and payers can still collude, money can be reused, and costs differ." : "Observations above are facts about the arithmetic, not predictions about anyone's behaviour."}</p>
            </>
          ) : (
            <Note tone="warn"><p className="font-semibold">Fix the inputs to see the exposure.</p><ul className="mt-1 list-disc pl-5">{Object.values(p.errors).map((e) => <li key={e}>{e}</li>)}</ul></Note>
          )}
        </div>
      </div>
    </>
  );
}
