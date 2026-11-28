"use client";
import { Check, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Note } from "@/components/ui/states";
import { chain } from "@/lib/config";
import { fmtDuration, short } from "@/lib/format";
import { useQieId, type NameResolution } from "@/lib/qieid";
import { useWallet } from "@/lib/wallet";
import { PRESETS, type BuilderCheck, type Draft, type PresetId } from "@/lib/wizard";
import { cn } from "@/lib/utils";
import { Field } from "./Field";

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** How a QIE ID lookup came out, with when and how long it took: evidence the person can weigh, not a verdict. */
export function ResolutionNote({ r }: { r: NameResolution | undefined }) {
  if (!r) return <span className="text-mid">Looking up the QIE ID…</span>;
  const meta = `Checked ${when(r.checkedAt)} in ${r.ms} ms.`;
  if (r.status === "unregistered") return <span className="text-alarm">{r.reason} {meta}</span>;
  if (r.status === "unavailable") return <span className="text-alarm">{r.reason}</span>;
  const rev = r.reverse;
  return (
    <span className="text-mid">
      <span className="font-mono text-xs text-ink">{short(r.address)}</span>{" "}
      {rev.kind === "same" ? "The address points back to this name, so both directions agree."
        : rev.kind === "different" ? <>The address&apos;s default QIE ID is <b className="text-ink">{rev.name}</b>, not this name. The wallet may own both names; confirm it is the one you mean.</>
        : rev.kind === "none" ? "The address has no QIE ID pointing back to it, so this name is a one-way claim. Confirm the address with the builder."
        : "The reverse check could not be made."}{" "}
      {meta}
    </span>
  );
}

export function StageDetails({ draft, builder, resolution, showErrors, onChange, onPreset }: {
  draft: Draft; builder: BuilderCheck; resolution: NameResolution | undefined; showErrors: boolean;
  onChange: (patch: Partial<Draft>) => void; onPreset: (id: Exclude<PresetId, "custom">) => void;
}) {
  const w = useWallet();
  const funderName = useQieId(w.account);
  const typed = draft.beneficiary.trim() !== "";
  const error = builder.status === "invalid" && (typed || showErrors) ? builder.message : builder.status === "empty" && showErrors ? "Enter the builder's wallet address or QIE ID." : undefined;
  const isName = /\.qie$/i.test(draft.beneficiary.trim());

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="what" className="flex flex-col gap-4">
        <h3 id="what" className="heading text-3xl">What this programme does</h3>
        <ol className="grid gap-3 md:grid-cols-3">
          {[
            ["You fund a grant up front", "The whole amount goes into escrow in the contract when you create the programme. Nobody, including you, can change the terms afterwards."],
            ["A builder earns it by activating merchants", "A merchant wallet is activated when a customer pays it twice, a set time apart. The builder is paid tier by tier as enough wallets activate."],
            ["What is not earned comes back", "After the programme ends, any tier that was not earned can be refunded to you. The contract has no admin and no other way to move the money."],
          ].map(([t, body], i) => (
            <li key={t} className="plate flex flex-col gap-2 rounded-xl p-4">
              <span className="silk">0{i + 1}</span>
              <p className="font-semibold">{t}</p>
              <p className="text-sm text-mid">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="parties" className="flex flex-col gap-4">
        <h3 id="parties" className="heading text-3xl">Who is involved</h3>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="plate flex flex-col gap-3 rounded-xl p-4" data-funder>
            <p className="silk">Funder: you</p>
            {w.account ? (
              <>
                <p className="flex items-center gap-2 text-sm"><span aria-hidden className="led" data-kind={w.wrongChain ? undefined : "go"} /><span translate="no" className="min-w-0 break-all font-mono text-[0.8125rem]">{funderName ? `${funderName} · ${short(w.account)}` : w.account}</span></p>
                <p className="text-sm text-mid">{w.wrongChain ? `Your wallet is on another network. Switch to ${chain.name} before you fund.` : "Deposits the grant and receives any refund. Cannot be the builder or in the cohort."}</p>
                {w.wrongChain && <Button size="sm" variant="alarm" onClick={w.switchChain}>Switch to {chain.name}</Button>}
              </>
            ) : (
              <>
                <p className="text-sm text-mid">The funder is the wallet that pays for the programme and receives any refund. You can design the programme now and connect when it is time to fund.</p>
                <Button size="sm" variant="outline" onClick={() => void w.connect()}><Wallet aria-hidden /> Connect wallet</Button>
              </>
            )}
          </div>
          <div className="plate flex flex-col gap-3 rounded-xl p-4">
            <Field
              id="builder"
              label="Builder: who receives earned funding"
              hint="A wallet address or a QIE ID. Earned tiers are paid to this wallet. The builder cannot add merchants or create invoices."
              error={error}
            >
              <Input
                id="builder" name="builder" className="font-mono text-[0.8125rem]" placeholder="0x…  or  name.qie" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                value={draft.beneficiary} onChange={(e) => onChange({ beneficiary: e.target.value.trim() })}
                aria-invalid={!!error} aria-describedby="builder-msg" data-testid="builder"
              />
            </Field>
            {builder.status === "ok" && (
              <p className="flex items-start gap-2 text-sm" data-builder-ok>
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-go-ink" strokeWidth={3} />
                <span className="min-w-0 break-all"><span className="font-mono text-xs">{builder.address}</span>{builder.name ? <> <span className="text-mid">from</span> <b>{builder.name}</b></> : null}</span>
              </p>
            )}
            {isName && builder.status !== "invalid" && <p className="text-sm" data-builder-resolution><ResolutionNote r={resolution} /></p>}
          </div>
        </div>
      </section>

      <section aria-labelledby="presets" className="flex flex-col gap-4">
        <div>
          <h3 id="presets" className="heading text-3xl">Start from a preset</h3>
          <p className="mt-2 max-w-[62ch] text-mid">A preset fills the conditions and milestones for you. Every number stays editable in the next stages. A rehearsal shows the mechanism in one sitting; it is not a pilot.</p>
        </div>
        <div role="radiogroup" aria-label="Programme preset" className="grid gap-3 md:grid-cols-2">
          {PRESETS.map((p) => {
            const on = draft.preset === p.id;
            return (
              <button
                key={p.id} type="button" role="radio" aria-checked={on} data-preset={p.id} onClick={() => onPreset(p.id)}
                className={cn("plate flex flex-col items-start gap-2 rounded-xl border-2 p-4 text-left transition-[border-color,box-shadow] duration-[var(--dur-fast)]", on ? "border-ink shadow-raised" : "border-transparent hover:border-edge")}
              >
                <span className="flex w-full items-center justify-between gap-3">
                  <span className="heading text-2xl">{p.title}</span>
                  <span className="silk flex items-center gap-2"><span aria-hidden className="led" data-kind={on ? undefined : "off"} />{on ? "Selected" : p.kind === "rehearsal" ? "Not a pilot" : "Pilot"}</span>
                </span>
                <span className="text-sm text-mid">{p.summary}</span>
                <span className="tnum text-xs text-mid">{fmtDuration(p.lasts)} · repeat after {p.gapN} {p.gapUnit} · minimum {p.minAmt}</span>
              </button>
            );
          })}
        </div>
        {draft.preset === "custom" && <Note>You have changed a preset&apos;s numbers, so this programme is custom. Choose a preset again to restore its numbers.</Note>}
      </section>
    </div>
  );
}
