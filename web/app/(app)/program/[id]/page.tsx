"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { use, useRef, useState } from "react";
import { Mark } from "@/components/brand/Mark";
import { MilestonesTab } from "@/components/dashboard/MilestonesTab";
import { OverviewTab } from "@/components/dashboard/OverviewTab";
import { Scoreboard } from "@/components/dashboard/Scoreboard";
import { TabList, TabPanel, useHashTab, type TabDef } from "@/components/dashboard/Tabs";
import { Activity } from "@/components/programme/Activity";
import { PolicySentence } from "@/components/programme/PolicySentence";
import { ScoreStrip } from "@/components/programme/ScoreStrip";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { LedgerSkeleton } from "@/components/ledger/Ledger";
import { CountRoll } from "@/components/ledger/CountRoll";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { shortId } from "@/lib/ids";
import { useTx } from "@/lib/tx";
import { useProgram } from "@/lib/useProgram";
import { useWallet } from "@/lib/wallet";

const TabLoading = () => <div aria-busy="true" aria-label="Loading this tab"><Skeleton className="h-48 w-full" /></div>;
const lazyTab = <P extends object>(load: () => Promise<React.ComponentType<P>>) => dynamic(load, { loading: TabLoading });
const CohortTab = lazyTab(() => import("@/components/dashboard/CohortTab").then((m) => m.CohortTab));
const IntegrityTab = lazyTab(() => import("@/components/dashboard/IntegrityTab").then((m) => m.IntegrityTab));
const PolicyTab = lazyTab(() => import("@/components/dashboard/PolicyTab").then((m) => m.PolicyTab));
const ReportsTab = lazyTab(() => import("@/components/dashboard/ReportsTab").then((m) => m.ReportsTab));

const TABS: readonly TabDef[] = [
  { id: "overview", label: "Overview" },
  { id: "milestones", label: "Milestones" },
  { id: "cohort", label: "Merchant cohort" },
  { id: "activity", label: "Activity" },
  { id: "integrity", label: "Integrity" },
  { id: "policy", label: "Policy" },
  { id: "reports", label: "Reports" },
];
const TAB_IDS = TABS.map((t) => t.id);

export default function ProgrammePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useWallet();
  const p = useProgram(id);
  const tx = useTx(`settle:${id}`);
  const [activeTier, setActiveTier] = useState<1 | 2>();
  const [tab, setTab] = useHashTab(TAB_IDS, "overview");
  const board = useRef<HTMLDivElement>(null);

  if (p.status === "unconfigured") return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (p.status === "error") {
    return <ErrorPanel level={1} title={p.notFound ? `Programme ${shortId(id)} does not exist` : "Could not read the programme"} onRetry={p.notFound ? undefined : p.refresh}>{p.message}</ErrorPanel>;
  }
  if (p.status === "loading") {
    return (
      <div className="flex min-h-[100dvh] flex-col gap-8" aria-busy="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-24 w-full max-w-3xl" />
        <Skeleton className="h-40 w-full" />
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
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="text-sm text-mid">
            <Link className="link inline-flex min-h-10 items-center" href="/programmes">Programmes</Link> <span aria-hidden>/</span> <span aria-current="page">Programme #{id}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <ReadStamp fetchedAt={v.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} block={v.chainBlock} stale={p.stale} />
            <CopyButton value={typeof window !== "undefined" ? window.location.href.split("#")[0] : ""} label="Copy link" />
            <Button asChild variant="quiet" size="sm"><Link href={`/program/${id}/report`}>Evidence report</Link></Button>
            <Button asChild variant="quiet" size="sm"><Link href={`/program/${id}/merchant`}>Merchant view</Link></Button>
          </div>
        </div>
        <h1 className="heading text-[clamp(2.25rem,5.5vw,4rem)]">
          <span className="sr-only">Programme {id}: </span>
          <Mark kind="activated" className="mr-[0.22em] ml-[0.06em] size-[0.52em] align-[0.04em]" />
          Activated <CountRoll value={v.program.activatedCount} /> of {v.program.rosterSize} enrolled wallets
        </h1>
        <div className="max-w-[72ch] text-[0.9375rem]">
          <PolicySentence p={{ builder: t.beneficiary, roster: v.program.rosterSize, threshold1: t.threshold1, reward1: t.amount1, threshold2: t.threshold2, reward2: t.amount2, minAmount: t.minAmount, gapSeconds: v.minGap }} />
        </div>
      </header>

      <div ref={board}><Scoreboard v={v} /></div>
      <ScoreStrip v={v} watch={board} className="lg:left-[17rem]" />

      <div>
        <TabList tabs={TABS} active={tab} onChange={setTab} label="Programme sections" />
        <TabPanel id="overview" active={tab}><OverviewTab v={v} /></TabPanel>
        <TabPanel id="milestones" active={tab}>
          <MilestonesTab v={v} tx={tx.state} wallet={wallet} onConnect={() => void w.connect()} onSwitch={w.switchChain} activeTier={activeTier} onClaim={(n) => act("claim", n)} onRefund={(n) => act("refund", n)} onRecheck={() => void tx.recheck(() => p.refresh())} onSendAgain={tx.reset} />
        </TabPanel>
        <TabPanel id="cohort" active={tab}><CohortTab v={v} /></TabPanel>
        <TabPanel id="activity" active={tab}>
          <section aria-labelledby="a-h" className="flex flex-col gap-4">
            <div>
              <h2 id="a-h" className="heading text-3xl md:text-4xl">Activity</h2>
              <p className="mt-2 max-w-[66ch] text-sm text-mid">Payments, activations, tiers, claims and refunds, newest first, each with its transaction. Invoice creation is not listed: it moves no money.</p>
            </div>
            <Activity events={v.events} history={v.history} />
          </section>
        </TabPanel>
        <TabPanel id="integrity" active={tab}><IntegrityTab v={v} /></TabPanel>
        <TabPanel id="policy" active={tab}><PolicyTab v={v} /></TabPanel>
        <TabPanel id="reports" active={tab}><ReportsTab v={v} /></TabPanel>
      </div>
    </div>
  );
}
