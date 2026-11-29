"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Ledger, LedgerSkeleton } from "@/components/ledger/Ledger";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Button } from "@/components/ui/button";
import { FEATURED_PROGRAM_ID, TOKEN_SYMBOL, chain } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtDuration, fmtToken, fmtAmount } from "@/lib/format";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { useProgram } from "@/lib/useProgram";

const WORD = ["locked", "earned", "claimed", "refunded"] as const;

function summary(v: ProgramView) {
  const t = v.program.terms;
  const tier = (n: 1 | 2, amt: bigint, s: number) => `tier ${n} ${WORD[s]} (${fmtAmount(amt)})`;
  const first = `${v.program.activatedCount} of ${v.program.rosterSize} enrolled wallets activated`;
  return `${first}. ${tier(1, t.amount1, v.tiers[0]).replace(/^t/, "T")}, ${tier(2, t.amount2, v.tiers[1])}.`;
}

/** The landing page's proof: a real programme, read from the chain on load. Nothing here is typed in. */
export function Featured() {
  const p = useProgram(FEATURED_PROGRAM_ID);
  return (
    <section aria-labelledby="live-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="live-heading" className="heading text-3xl md:text-4xl">Programme #{FEATURED_PROGRAM_ID} on {chain.name}</h2>
          {p.status === "ready" && <p className="mt-2 text-mid">{summary(p.view)} <ReadStamp fetchedAt={p.view.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} stale={p.stale} /></p>}
        </div>
        <Button asChild variant="quiet">
          <Link href={`/program/${FEATURED_PROGRAM_ID}`}>Open the full dashboard <ArrowRight aria-hidden /></Link>
        </Button>
      </div>
      {p.status === "ready" && p.view.rehearsal && (
        <Note tone="warn">
          <b>Rehearsal.</b> Its repeat interval is {fmtDuration(p.view.minGap)}, far shorter than a real pilot, and the builder ran it on their own wallets to show
          the mechanism working on mainnet. It is not traction.
        </Note>
      )}
      {p.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
      {p.status === "loading" && <LedgerSkeleton rows={3} />}
      {p.status === "error" && <ErrorPanel title="Could not read the programme" onRetry={p.refresh}>{p.message}</ErrorPanel>}
      {p.status === "ready" && <Ledger v={p.view} />}
    </section>
  );
}
