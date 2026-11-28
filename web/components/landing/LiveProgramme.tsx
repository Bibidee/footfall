"use client";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useFeatured } from "@/components/landing/FeaturedProvider";
import { Button } from "@/components/ui/button";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { FEATURED_PROGRAM_ID, TOKEN_SYMBOL, chain, txUrl } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtDuration, fmtToken } from "@/lib/format";

const WORD = ["locked", "earned, unclaimed", "claimed", "refunded"] as const;

function Fact({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <div className="plate rounded-xl p-5">
      <p className="text-sm text-mid">{label}</p>
      <p className="tnum heading mt-1 text-4xl md:text-5xl">{value}{unit && <span className="ml-1.5 font-sans text-sm font-medium text-mid">{unit}</span>}</p>
      {note && <p className="mt-1 text-xs text-mid">{note}</p>}
    </div>
  );
}

function evidence(v: ProgramView): { label: string; tx: string }[] {
  const tx = (name: string) => v.events.find((e) => e.name === name)?.tx as string | undefined;
  const out: { label: string; tx: string }[] = [];
  for (const [label, name] of [["Funding transaction", "ProgramCreated"], ["Reward claim", "Claimed"], ["Refund of the unearned tier", "Refunded"]] as const) {
    const h = tx(name);
    if (h) out.push({ label, tx: h });
  }
  return out;
}

/** A real recorded programme, read from the chain: what was committed, what activated, what was paid and what came back, each with its evidence. */
export function LiveProgramme() {
  const p = useFeatured();
  const v = p.status === "ready" ? p.view : undefined;
  const t = v?.program.terms;
  return (
    <section aria-labelledby="live" id="product" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 id="live" className="heading text-4xl md:text-5xl">A real programme, on {chain.name}</h2>
        <p className="silk flex items-center gap-2"><span aria-hidden className="led" />Project-operated rehearsal</p>
      </div>
      {p.status === "loading" && <div aria-busy="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Skeleton className="h-32" /><Skeleton className="h-32" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>}
      {p.status === "error" && <ErrorPanel title="Could not read the programme" onRetry={p.refresh}>{p.message}</ErrorPanel>}
      {v && t && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-live-facts>
            <Fact label="Committed funding" value={fmtToken(v.escrow.deposited)} unit={TOKEN_SYMBOL} note={`Fixed for ${fmtDuration(v.end - v.start)}`} />
            <Fact label="Activated wallets" value={`${v.program.activatedCount} of ${v.program.rosterSize}`} note="Each paid twice, at least the interval apart" />
            <Fact label="Claimed by the builder" value={fmtToken(v.escrow.claimed)} unit={TOKEN_SYMBOL} note={`Tier 1: ${t.threshold1} wallets, ${fmtAmount(t.amount1)}, ${WORD[v.tiers[0]]}`} />
            <Fact label="Refunded to the funder" value={fmtToken(v.escrow.refunded)} unit={TOKEN_SYMBOL} note={`Tier 2: ${t.threshold2} wallets, ${fmtAmount(t.amount2)}, ${WORD[v.tiers[1]]}`} />
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild><Link href={`/program/${FEATURED_PROGRAM_ID}`}>Open programme #{FEATURED_PROGRAM_ID} <ArrowRight aria-hidden /></Link></Button>
            {evidence(v).map((e) => (
              <a key={e.label} className="link inline-flex items-center gap-1 text-sm font-medium" href={txUrl(e.tx)} target="_blank" rel="noreferrer">{e.label} <ArrowUpRight className="size-4" aria-hidden /></a>
            ))}
          </div>
          {v.rehearsal && (
            <Note tone="warn" className="max-w-[78ch]">
              <b>Rehearsal.</b> The repeat interval is {fmtDuration(v.minGap)}, far shorter than a real pilot, and the builder ran it on their own wallets to show the mechanism on mainnet. It is not traction.
            </Note>
          )}
        </>
      )}
    </section>
  );
}
