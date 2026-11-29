"use client";
import Link from "next/link";
import { use } from "react";
import { EvidenceView } from "@/components/report/EvidenceView";
import { LedgerSkeleton } from "@/components/ledger/Ledger";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { PageHeader } from "@/components/shell/PageHeader";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { shortId } from "@/lib/ids";
import { useProgram } from "@/lib/useProgram";

export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const p = useProgram(id);
  if (p.status === "unconfigured") return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (p.status === "error") return <ErrorPanel level={1} title={p.notFound ? `Programme ${shortId(id)} does not exist` : "Could not read the programme"} onRetry={p.notFound ? undefined : p.refresh}>{p.message}</ErrorPanel>;
  if (p.status === "loading") return <div className="flex min-h-[100dvh] flex-col gap-8" aria-busy="true"><Skeleton className="h-4 w-40" /><Skeleton className="h-24 w-full max-w-3xl" /><LedgerSkeleton /></div>;
  return (
    <>
      <PageHeader title={`Evidence report, programme #${id}`} actions={<div className="print:hidden"><ReadStamp fetchedAt={p.view.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} block={p.view.chainBlock} stale={p.stale} /></div>}>
        <span className="print:hidden"><Link className="link" href={`/program/${id}`}>Programme #{id}</Link>. </span>Why the money was or was not released, in a form that can be checked without trusting this page. No wallet is needed.
      </PageHeader>
      <EvidenceView v={p.view} />
    </>
  );
}
