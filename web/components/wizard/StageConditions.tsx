"use client";
import { Input } from "@/components/ui/input";
import { Note } from "@/components/ui/states";
import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtAmount, fmtDuration } from "@/lib/format";
import { UNIT, type Conditions, type Draft, type Unit } from "@/lib/wizard";
import { cn } from "@/lib/utils";
import { Field } from "./Field";

const stamp = (sec: number) => new Date(sec * 1000).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const utc = (sec: number) => new Date(sec * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return "your local time"; } };

/**
 * Two payments an interval apart, drawn on the programme's own window: the first pad lights, a hatched stretch marks the time in which
 * a second payment does not count as the activating one, and the jade pad is the earliest the activating payment can land.
 */
export function IntervalExample({ c }: { c: Conditions }) {
  const ok = c.startSec !== undefined && c.endSec !== undefined && c.gapSeconds !== undefined && c.minAmount !== undefined;
  if (!ok) return <div className="plate rounded-xl p-5 text-sm text-mid" data-interval-example="empty">Fill in the window, the interval and the minimum to see an example.</div>;
  const window = c.endSec! - c.startSec!;
  const frac = Math.min(0.82, Math.max(0.12, c.gapSeconds! / window));
  const first = 6;                 // % along the track
  const second = first + frac * 88; // %
  return (
    <figure className="plate flex flex-col gap-4 rounded-xl p-5" data-interval-example="ready" aria-label="Example of two payments separated by the repeat interval">
      <div className="relative h-14" aria-hidden>
        <span className="absolute inset-x-0 top-5 h-2 rounded-full bg-sunk shadow-well" />
        <span className="hatch-soft absolute top-5 h-2 rounded-full" style={{ left: `${first}%`, width: `${second - first}%` }} />
        <span className="mark absolute top-2" data-mark="payment" style={{ left: `${first}%`, width: "1.6rem", height: "2.2rem", transform: "translateX(-50%)" }} />
        <span className="mark absolute top-2" data-mark="activated" style={{ left: `${second}%`, width: "1.6rem", height: "2.2rem", transform: "translateX(-50%)" }} />
        <span className="absolute right-0 top-1 flex h-10 items-center border-r-2 border-ink pr-1.5 text-[0.6875rem] text-mid">End</span>
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm" data-interval-legend>
        <li className="flex items-center gap-2"><span aria-hidden className="mark h-5 w-3.5" data-mark="payment" /><span><b>First payment</b>, any time from {stamp(c.startSec!)}</span></li>
        <li className="flex items-center gap-2"><span aria-hidden className="hatch-soft inline-block h-2 w-8 rounded-full" /><span>{fmtDuration(c.gapSeconds!)} in which a second payment does not activate</span></li>
        <li className="flex items-center gap-2"><span aria-hidden className="mark h-5 w-3.5" data-mark="activated" /><span><b>Activating payment</b>, the earliest {fmtDuration(c.gapSeconds!)} after the first</span></li>
      </ul>
      <figcaption className="text-sm text-mid">
        A customer pays the merchant at least <b className="text-ink">{fmtAmount(c.minAmount!)}</b> once. After {fmtDuration(c.gapSeconds!)}, the same merchant is paid at least {fmtAmount(c.minAmount!)} again, by anyone who is not the merchant, the funder, the builder or another enrolled wallet.
        A second payment inside the hatched stretch is recorded but does not activate the wallet. Both payments must land inside the window: {stamp(c.startSec!)} to {stamp(c.endSec!)}.
      </figcaption>
    </figure>
  );
}

export function StageConditions({ draft, c, showErrors, chainNow, onChange }: {
  draft: Draft; c: Conditions; showErrors: boolean; chainNow: number; onChange: (patch: Partial<Draft>) => void;
}) {
  const err = (key: keyof Conditions["fieldErrors"], value: string) => (value.trim() !== "" || showErrors ? c.fieldErrors[key] : undefined);
  const e = {
    minAmt: err("minAmt", draft.minAmt), gap: err("gap", draft.gapN), start: err("start", draft.start), end: err("end", draft.end),
  };
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="rule" className="flex flex-col gap-3">
        <h3 id="rule" className="heading text-3xl">What counts as activated</h3>
        <p className="max-w-[68ch] text-mid">
          A merchant wallet is <b className="text-ink">activated</b> when two invoices it created are paid in {TOKEN_SYMBOL}, each for at least the minimum, the second at least the repeat interval after the first, both inside the programme window.
          Repeat payment, not a single sign-up, is what the grant pays for.
        </p>
      </section>

      <section aria-labelledby="fields" className="grid gap-5 md:grid-cols-2">
        <h3 id="fields" className="sr-only">Conditions</h3>
        <Field id="min" label={`Minimum qualifying invoice (${TOKEN_SYMBOL})`} hint="Smaller invoices are refused by the contract, so they can never count." error={e.minAmt}>
          <Input id="min" name="minimum" autoComplete="off" inputMode="decimal" className="tnum" value={draft.minAmt} onChange={(ev) => onChange({ minAmt: ev.target.value })} aria-invalid={!!e.minAmt} aria-describedby="min-msg" data-testid="min" />
        </Field>
        <Field id="gap" label="Required repeat interval" hint="A second payment counts only this long after the first." error={e.gap}>
          <div className="flex gap-2">
            <Input id="gap" name="interval" autoComplete="off" inputMode="decimal" className="tnum" value={draft.gapN} onChange={(ev) => onChange({ gapN: ev.target.value })} aria-invalid={!!e.gap} aria-describedby="gap-msg" data-testid="gap" />
            <select name="interval-unit" aria-label="Interval unit" value={draft.gapUnit} onChange={(ev) => onChange({ gapUnit: ev.target.value as Unit })}
              className="select h-11 w-36 rounded-md border border-input bg-sunk pl-3.5 text-ink shadow-well focus-visible:border-ink focus-visible:bg-white md:h-10">
              {(Object.keys(UNIT) as Unit[]).map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </Field>
        <Field id="start" label="Programme starts" hint={`In your time (${zone()}). A start in the past opens the programme at once.`} error={e.start}>
          <Input id="start" name="start" autoComplete="off" type="datetime-local" value={draft.start} onChange={(ev) => onChange({ start: ev.target.value })} aria-invalid={!!e.start} aria-describedby="start-msg" data-testid="start" />
        </Field>
        <Field id="end" label="Programme expires" hint="Also the last moment an invoice can be paid. Refunds open at this time." error={e.end}>
          <Input id="end" name="end" autoComplete="off" type="datetime-local" value={draft.end} onChange={(ev) => onChange({ end: ev.target.value })} aria-invalid={!!e.end} aria-describedby="end-msg" data-testid="end" />
        </Field>
      </section>

      <p className="text-sm text-mid" data-chain-clock>
        The contract compares against the chain&apos;s clock, which reads <b className="tnum text-ink">{utc(Math.floor(chainNow / 1000))}</b>. {c.startSec !== undefined && c.endSec !== undefined && <>Your window is {utc(c.startSec)} to {utc(c.endSec)}.</>}
      </p>

      {c.rehearsal && <Note tone="warn"><b>This is a rehearsal.</b> A repeat interval under 24 hours shows the mechanism but is not a real pilot. Label it that way and keep it out of any traction claim.</Note>}

      <section aria-labelledby="example" className="flex flex-col gap-3">
        <h3 id="example" className="heading text-3xl">What that looks like</h3>
        <IntervalExample c={c} />
      </section>
    </div>
  );
}
