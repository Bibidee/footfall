"use client";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Addr } from "@/components/ui/addr";
import { Note } from "@/components/ui/states";
import { analyse, type WalletStatus } from "@/lib/analytics";
import { txUrl } from "@/lib/config";
import { chainNowOf, type ProgramView, type Timeline } from "@/lib/data";
import { fmtAmount, fmtStamp } from "@/lib/format";
import { useQieId } from "@/lib/qieid";
import { cn } from "@/lib/utils";

function describe(s: WalletStatus, minAmount: bigint): { label: string; detail?: string; kind: string } {
  switch (s.kind) {
    case "activated": return { label: "Activated", detail: s.at ? fmtStamp(s.at) : undefined, kind: "activated" };
    case "awaiting-first": return { label: "Awaiting a first payment", kind: "waiting" };
    case "awaiting-repeat": return { label: "Awaiting the repeat payment", detail: `Counts from ${fmtStamp(s.eligibleAt)}`, kind: "waiting" };
    case "eligible": return { label: "Eligible now", detail: `The next payment of at least ${fmtAmount(minAmount)} activates it`, kind: "eligible" };
    case "closed": return { label: "Closed without activating", detail: s.hadFirst ? "Received a first payment only" : "Never received a payment", kind: "closed" };
  }
}

function Evidence({ tl, role }: { tl: Timeline; role: "first" | "activation" }) {
  const m = tl.marks.find((x) => x.role === role);
  if (!m) return <span className="text-mid">None</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <span className="tnum">{fmtStamp(m.at)} · {fmtAmount(m.amount)}</span>
      {m.tx ? <a className="link inline-flex w-fit items-center gap-1 text-xs" href={txUrl(m.tx)} target="_blank" rel="noreferrer">Transaction <ArrowUpRight className="size-3" aria-hidden /></a>
        : <span className="text-xs text-mid">Transaction link not loaded</span>}
    </span>
  );
}

function Wallet({ address, lookup }: { address: string; lookup: boolean }) {
  const name = useQieId(address, lookup);
  return <span className="flex flex-col gap-0.5">{name && <b translate="no" className="text-sm">{name}</b>}<Addr a={address} /></span>;
}

export function CohortTab({ v }: { v: ProgramView }) {
  const [lookup, setLookup] = useState(false);
  const now = chainNowOf(v);
  const a = analyse(v, now);
  const minAmount = v.program.terms.minAmount;
  const rows = v.timelines.map((tl, i) => ({ tl, i, s: describe(a.statuses.get(tl.address.toLowerCase())!, minAmount) }));
  return (
    <div className="flex flex-col gap-6" data-cohort>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="heading text-3xl md:text-4xl">Merchant cohort</h2>
          <p className="mt-2 max-w-[68ch] text-sm text-mid">
            The {v.program.rosterSize} wallets enrolled when the programme was created. The cohort cannot change. Payment times and amounts come from the contract; the transaction links come from event history.
          </p>
        </div>
        <Button variant="quiet" size="sm" onClick={() => setLookup(true)} disabled={lookup}>{lookup ? "Looking up QIE IDs…" : "Show QIE IDs"}</Button>
      </div>
      {lookup && <p className="text-xs text-mid">QIE IDs come from QIE&apos;s public read-only lookup, one wallet at a time. A wallet shown without a name has none, or the service could not say.</p>}
      {v.history.status !== "ready" && <Note>{v.history.status === "loading" ? "Transaction links are still loading. Everything else on this tab comes straight from the contract." : v.history.note}</Note>}

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[56rem] text-left text-sm">
          <caption className="sr-only">Enrolled merchant wallets and their activation evidence</caption>
          <thead><tr className="silk border-b border-rule"><th scope="col" className="py-2.5 pr-3 font-semibold">#</th><th scope="col" className="py-2.5 pr-4 font-semibold">Wallet</th><th scope="col" className="py-2.5 pr-4 font-semibold">Status</th><th scope="col" className="py-2.5 pr-4 font-semibold">First payment</th><th scope="col" className="py-2.5 pr-4 font-semibold">Activating payment</th><th scope="col" className="py-2.5 pr-4 font-semibold">Payments</th><th scope="col" className="py-2.5 font-semibold">Repeat counts from</th></tr></thead>
          <tbody>
            {rows.map(({ tl, i, s }) => (
              <tr key={tl.address} className="border-b border-rule align-top" data-wallet-row data-kind={s.kind}>
                <td className="tnum py-3 pr-3 text-mid">{i + 1}</td>
                <td className="whitespace-nowrap py-3 pr-4"><Wallet address={tl.address} lookup={lookup} /></td>
                <td className="py-3 pr-4"><span className="flex items-start gap-2"><span aria-hidden className="led mt-1.5" data-kind={s.kind === "activated" ? "go" : s.kind === "eligible" ? undefined : "off"} /><span><b>{s.label}</b>{s.detail && <span className="block text-xs text-mid">{s.detail}</span>}</span></span></td>
                <td className="py-3 pr-4"><Evidence tl={tl} role="first" /></td>
                <td className="py-3 pr-4">{tl.activated ? <Evidence tl={tl} role="activation" /> : <span className="text-mid">Not yet</span>}</td>
                <td className="tnum py-3 pr-4">{tl.paidCount}{tl.extraCount > 0 && <span className="block text-xs text-mid">{tl.extraCount} additional</span>}</td>
                <td className="tnum py-3">{tl.repeatEligibleAt && !tl.activated ? fmtStamp(tl.repeatEligibleAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ol className="flex flex-col gap-3 md:hidden">
        {rows.map(({ tl, i, s }) => (
          <li key={tl.address} className={cn("plate flex flex-col gap-3 rounded-xl p-4")} data-wallet-row data-kind={s.kind}>
            <div className="flex items-start justify-between gap-3"><span className="tnum text-sm text-mid">#{i + 1}</span><Wallet address={tl.address} lookup={lookup} /></div>
            <p className="flex items-start gap-2 text-sm"><span aria-hidden className="led mt-1.5" data-kind={s.kind === "activated" ? "go" : s.kind === "eligible" ? undefined : "off"} /><span><b>{s.label}</b>{s.detail && <span className="block text-xs text-mid">{s.detail}</span>}</span></p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-mid">First payment</dt><dd><Evidence tl={tl} role="first" /></dd>
              <dt className="text-mid">Activating</dt><dd>{tl.activated ? <Evidence tl={tl} role="activation" /> : <span className="text-mid">Not yet</span>}</dd>
              <dt className="text-mid">Payments</dt><dd className="tnum">{tl.paidCount}{tl.extraCount > 0 ? ` (${tl.extraCount} additional)` : ""}</dd>
            </dl>
          </li>
        ))}
      </ol>
    </div>
  );
}
