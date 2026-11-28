"use client";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EXPLORER, TOKEN_SYMBOL } from "@/lib/config";
import { fmtAmount, fmtToken } from "@/lib/format";
import { useSolvency } from "@/lib/useDiscovery";
import { cn } from "@/lib/utils";

const ago = (ms: number, now: number) => { const s = Math.max(0, Math.round((now - ms) / 1000)); return s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`; };

/**
 * The escrow's holdings against its recorded obligations, read at one block. A deficit is shown as one: the interface cannot stop
 * anyone from interacting with the contract directly and has no emergency control, so it reports and advises.
 */
export function SolvencyCard({ className }: { className?: string }) {
  const s = useSolvency();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(id); }, []);
  if (s.status === "unconfigured") return null;
  const refresh = (
    <Button variant="ghost" size="icon-sm" onClick={s.refresh} disabled={s.refreshing} aria-label="Check the escrow again">
      <RefreshCw className={cn("size-4", s.refreshing && "motion-safe:animate-spin")} aria-hidden />
    </Button>
  );
  if (s.status === "loading") return <Skeleton className={cn("h-44 w-full", className)} />;
  if (s.status === "error") {
    return (
      <section aria-label="Escrow solvency" className={cn("plate rounded-xl p-5", className)} role="status">
        <p className="silk flex items-center gap-2"><span aria-hidden className="led" data-kind="off" />Escrow solvency</p>
        <p className="mt-2 text-sm">{s.message}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={s.refresh}>Check again</Button>
      </section>
    );
  }
  const d = s.data;
  const deficit = d.surplus < 0n;
  return (
    <section aria-label="Escrow solvency" className={cn("plate flex flex-col gap-4 rounded-xl p-5", deficit && "border-2 border-alarm", className)} data-solvent={d.solvent ? "yes" : "no"}>
      <div className="flex items-center justify-between gap-3">
        <p className="silk flex items-center gap-2"><span aria-hidden className="led" data-kind={deficit ? undefined : "go"} />Escrow solvency</p>
        {refresh}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div><p className="text-xs text-mid">Contract holds</p><p className="tnum heading text-3xl">{fmtToken(d.holdings)}</p><p className="text-xs text-mid">{TOKEN_SYMBOL}</p></div>
        <div><p className="text-xs text-mid">Recorded as owed</p><p className="tnum heading text-3xl">{fmtToken(d.liabilities)}</p><p className="text-xs text-mid">{TOKEN_SYMBOL}</p></div>
        <div><p className="text-xs text-mid">{deficit ? "Deficit" : "Surplus"}</p><p className={cn("tnum heading text-3xl", deficit && "text-alarm")}>{fmtToken(deficit ? -d.surplus : d.surplus)}</p><p className="text-xs text-mid">{TOKEN_SYMBOL}</p></div>
      </div>
      {deficit ? (
        <div role="alert" className="flex gap-3 rounded-lg border-2 border-alarm bg-white p-4 text-sm">
          <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-alarm" />
          <div>
            <p className="font-semibold text-alarm">The contract holds {fmtAmount(-d.surplus)} less than it records as owed.</p>
            <p className="mt-1">Do not deposit more until this is explained. Programme terms and earned rewards are unchanged on the chain, but the tokens to pay them are short; the settlement token&apos;s issuer can burn tokens held by any address (see Security). This page cannot stop anyone from calling the contract and has no emergency control. Check the contract&apos;s token transfers on the explorer and contact the programme&apos;s funder.</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-mid">Every recorded obligation is covered by what the contract holds. That is a statement about this moment, not a guarantee about the settlement token.</p>
      )}
      <p className="text-xs text-mid">
        Read from the QIE RPC at block <a className="link font-mono" href={`${EXPLORER}/block/${d.block}`} target="_blank" rel="noreferrer">{d.block.toString()}</a> (both numbers at that block), verified {ago(d.verifiedAt, now)}.
      </p>
    </section>
  );
}
