"use client";
import { Ledger } from "@/components/ledger/Ledger";
import { EscrowBar } from "@/components/programme/Escrow";
import { Note } from "@/components/ui/states";
import { analyse, type Metric } from "@/lib/analytics";
import { chainNowOf, type ProgramView } from "@/lib/data";
import { cn } from "@/lib/utils";

const GROUPS: { title: string; blurb: string; ids: string[] }[] = [
  { title: "Cohort progress", blurb: "Where each enrolled wallet stands. Read from contract state, so exact.", ids: ["activated", "activation-rate", "awaiting-first", "awaiting-repeat", "eligible-now"] },
  { title: "Payments", blurb: "Paid invoices, split by what they did for the policy. A payment is a paid invoice, not a distinct customer.", ids: ["total-payments", "qualifying-payments", "additional-payments", "gross-volume", "distinct-payers"] },
  { title: "Funding", blurb: "The commitment, what has been paid out, and per-wallet figures that need at least one activation to divide by.", ids: ["committed", "claimed", "cost-per-activated", "earned-per-activated", "duration"] },
];

function Tile({ m }: { m: Metric }) {
  return (
    <div className="plate flex min-w-0 flex-col gap-2 rounded-xl p-4" data-metric={m.id} data-complete={m.complete ? "yes" : "no"}>
      <p className="silk flex items-center justify-between gap-2">
        <span>{m.label}</span>
        {!m.complete && <span className="rounded-full border border-alarm px-2 py-0.5 text-[0.625rem] tracking-wider text-alarm">LOWER BOUND</span>}
      </p>
      <p className="tnum heading text-4xl" aria-label={`${m.label}: ${m.value ?? "not available yet"}`}>{m.value ?? <span className="text-mid">n/a</span>}</p>
      <p className="text-xs leading-relaxed text-mid">{m.note ? `${m.note} ` : ""}{m.basis}</p>
      <p className="mt-auto pt-1 text-[0.6875rem] text-mid">Source: {m.source}</p>
    </div>
  );
}

export function OverviewTab({ v }: { v: ProgramView }) {
  const now = chainNowOf(v);
  const a = analyse(v, now);
  return (
    <div className="flex flex-col gap-14">
      {v.rehearsal && (
        <Note tone="warn"><b>Rehearsal.</b> The repeat interval is under a day. A short-interval programme shows the mechanism; it is not traction and should not be presented as such.</Note>
      )}

      <section aria-labelledby="ledger" className="flex flex-col gap-4">
        <div>
          <h2 id="ledger" className="heading text-3xl md:text-4xl">Activation ledger</h2>
          <p className="mt-2 max-w-[66ch] text-sm text-mid">One track per enrolled wallet, drawn over the programme window. A lit pad is a payment, a ringed jade pad the payment that activated the wallet. Select a wallet to open its receipts.</p>
        </div>
        <Ledger v={v} />
      </section>

      <section aria-labelledby="escrow" className="flex flex-col gap-4">
        <h2 id="escrow" className="heading text-3xl md:text-4xl">Where the deposit is</h2>
        <EscrowBar v={v} />
      </section>

      <section aria-labelledby="analytics" className="flex flex-col gap-6" data-analytics>
        <div>
          <h2 id="analytics" className="heading text-3xl md:text-4xl">Programme analytics</h2>
          <p className="mt-2 max-w-[70ch] text-sm text-mid">
            Every figure says what it counts and out of what. {a.payments.complete
              ? `Payment amounts and payers are known for all ${a.payments.total} paid invoices.`
              : `Payment amounts and payers are known for ${a.payments.known} of the ${a.payments.total} paid invoices the contract counted, so the figures that need them are lower bounds, marked as such.`}
          </p>
        </div>
        {GROUPS.map((g) => (
          <div key={g.title} className="flex flex-col gap-3">
            <div><h3 className="heading text-2xl">{g.title}</h3><p className="text-sm text-mid">{g.blurb}</p></div>
            <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3")}>{g.ids.map((id) => <Tile key={id} m={a.by[id]} />)}</div>
          </div>
        ))}
      </section>
    </div>
  );
}
