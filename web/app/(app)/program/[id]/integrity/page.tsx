"use client";
import Link from "next/link";
import { use } from "react";
import { IntegrityView } from "@/components/integrity/IntegrityView";
import { LedgerSkeleton } from "@/components/ledger/Ledger";
import { PageHeader } from "@/components/shell/PageHeader";
import { ReadStamp } from "@/components/programme/ReadStamp";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { shortId } from "@/lib/ids";
import { useProgram } from "@/lib/useProgram";

export default function IntegrityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const p = useProgram(id);
  if (p.status === "unconfigured") return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (p.status === "error") return <ErrorPanel level={1} title={p.notFound ? `Programme ${shortId(id)} does not exist` : "Could not read the programme"} onRetry={p.notFound ? undefined : p.refresh}>{p.message}</ErrorPanel>;
  if (p.status === "loading") return <div className="flex min-h-[100dvh] flex-col gap-8" aria-busy="true"><Skeleton className="h-4 w-40" /><Skeleton className="h-24 w-full max-w-3xl" /><LedgerSkeleton /></div>;
  return (
    <>
      <PageHeader title="Adoption integrity" actions={<ReadStamp fetchedAt={p.view.fetchedAt} refreshing={p.refreshing} onRefresh={p.refresh} block={p.view.chainBlock} stale={p.stale} />}>
        <Link className="link" href={`/program/${id}`}>Programme #{id}</Link>. How the qualifying payments are distributed across payers, amounts and time, with the evidence behind each number. Observations, not verdicts: there is no score here.
      </PageHeader>
      <IntegrityView v={p.view} />
    </>
  );
}
