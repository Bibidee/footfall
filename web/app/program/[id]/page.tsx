"use client";
import Link from "next/link";
import { use, useRef, useState } from "react";
import { Activity } from "@/components/programme/Activity";
import { EscrowBar } from "@/components/programme/Escrow";
import { FixedPolicy } from "@/components/programme/FixedPolicy";
import { PolicySentence } from "@/components/programme/PolicySentence";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { ScoreStrip } from "@/components/programme/ScoreStrip";
import { MoneyStrip } from "@/components/stage/MoneyStrip";
import { Tiers } from "@/components/programme/Tiers";
import { Ledger, LedgerSkeleton } from "@/components/ledger/Ledger";
import { CountRoll } from "@/components/ledger/CountRoll";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { chainNowOf, type ProgramView } from "@/lib/data";
import { shortId } from "@/lib/ids";
import { fmtDuration, fmtStamp } from "@/lib/format";
import { useTx } from "@/lib/tx";
import { useProgram } from "@/lib/useProgram";
import { useWallet } from "@/lib/wallet";

function statusLine(v: ProgramView) {
  const now = chainNowOf(v);
  if (now < v.start) return `Starts ${fmtStamp(v.start)}`;
  if (now >= v.end) return `Ended ${fmtStamp(v.end)}`;
  return `Active until ${fmtStamp(v.end)}`;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="heading text-3xl md:text-4xl">{title}</h2>
      {children}
    </section>
  );
}

export default function ProgrammePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useWallet();
  const p = useProgram(id);
  const tx = useTx();
  const [activeTier, setActiveTier] = useState<1 | 2>();
  const headerRef = useRef<HTMLElement>(null);

  if (p.status === "unconfigured") return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (p.status === "error") {
    return <ErrorPanel title={p.notFound ? `Programme ${shortId(id)} does not exist` : "Could not read the programme"} onRetry={p.notFound ? undefined : p.refresh}>{p.message}</ErrorPanel>;
  }
  if (p.status === "loading") {
    return (
      <div className="flex min-h-[130dvh] flex-col gap-8" aria-busy="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-24 w-full max-w-3xl" />
        <LedgerSkeleton />
      </div>
    );
  }

  const v = p.view;
  const t = v.program.terms;
  const wallet: "none" | "wrong" | "ready" = !w.write ? "none" : w.wrongChain ? "wrong" : "ready";
  const act = async (kind: "claim" | "refund", n: 1 | 2) => {
    if (!w.write) return;
    setActiveTier(n);
    const r = await tx.run(`${kind} tier ${n}`, (onHash) => w.write![kind](BigInt(id), n, { onHash }));
    if (r) p.refresh();
  };

  return (
    <div className="flex flex-col gap-14 md:gap-20">
      <ScoreStrip v={v} watch={headerRef} />
      <header ref={headerRef} className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-mid">Programme #{id} · {statusLine(v)} · <ReadStamp fetchedAt={v.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} /></p>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={typeof window !== "undefined" ? window.location.href : ""} label="Copy link" />
            <Button asChild variant="quiet" size="sm"><Link href={`/program/${id}/merchant`}>Merchant view</Link></Button>
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end lg:gap-12">
          <h1 className="display text-[clamp(3rem,9vw,7rem)]">
            <span className="sr-only">Programme {id}: </span>
            <span aria-hidden className="ml-[0.1em] mr-[0.2em] inline-block size-[0.5em] bg-go align-[0.02em] outline outline-[0.04em] outline-offset-[0.06em] outline-ink" />
            Activated <CountRoll value={v.program.activatedCount} /> of {v.program.rosterSize} enrolled wallets
          </h1>
          <div className="text-[0.9375rem]">
            <PolicySentence
              p={{ builder: t.beneficiary, roster: v.program.rosterSize, threshold1: t.threshold1, reward1: t.amount1, threshold2: t.threshold2, reward2: t.amount2, minAmount: t.minAmount, gapSeconds: v.minGap }}
            />
          </div>
        </div>
        <MoneyStrip money={{ deposited: v.escrow.deposited, locked: v.escrow.locked, earned: v.escrow.earned, paid: v.escrow.claimed, returned: v.escrow.refunded }} size="lg" legend="keys" />
        {v.rehearsal && (
          <Note tone="warn">
            <b>Rehearsal.</b> The repeat interval is {fmtDuration(v.minGap)}. Short-interval programmes show the mechanism; they are not traction.
          </Note>
        )}
      </header>

      <Section id="ledger" title="Ledger">
        <p className="-mt-2 max-w-[62ch] text-sm text-mid">Select a wallet to open its two qualifying receipts. Everything here is read from the contract and its events.</p>
        <Ledger v={v} />
      </Section>

      <Section id="tiers" title="Tiers">
        <Tiers v={v} tx={tx.state} wallet={wallet} onConnect={w.connect} onSwitch={w.switchChain} activeTier={activeTier} onClaim={(n) => act("claim", n)} onRefund={(n) => act("refund", n)} />
      </Section>

      <Section id="escrow" title="Escrow">
        <EscrowBar v={v} />
      </Section>

      <Section id="policy" title="Fixed policy">
        <FixedPolicy v={v} />
      </Section>

      <Section id="activity" title="Activity">
        <Activity events={v.events} history={v.history} />
      </Section>
    </div>
  );
}
