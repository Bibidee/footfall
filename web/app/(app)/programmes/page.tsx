"use client";
import Link from "next/link";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Coverage } from "@/components/programme/Coverage";
import { ProgrammeList } from "@/components/programme/ProgrammeList";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { matches, statusOf, type Status } from "@/lib/discovery";
import { useDiscovery } from "@/lib/useDiscovery";
import { cn } from "@/lib/utils";

const FILTERS: { id: "all" | Status; label: string }[] = [
  { id: "all", label: "All" }, { id: "active", label: "Active" }, { id: "upcoming", label: "Upcoming" }, { id: "concluded", label: "Concluded" },
];

export default function ProgrammesPage() {
  const d = useDiscovery();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | Status>("all");
  const rows = useMemo(() => (d.status === "ready" ? d.items.filter((s) => matches(s, q) && (filter === "all" || statusOf(s, d.now) === filter)) : []), [d, q, filter]);

  return (
    <>
      <PageHeader title="Explore programmes" actions={<Button asChild><Link href="/create">Create a programme</Link></Button>}>
        Every programme on the Footfall contract, read from QIE Mainnet. Open any of them to inspect its terms, its merchants and the evidence behind each payout. No wallet needed.
      </PageHeader>

      {d.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
      {d.status === "loading" && <div className="grid gap-3" aria-busy="true" aria-label="Reading programmes from the chain"><Skeleton className="h-12" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {d.status === "error" && <ErrorPanel title="Could not list programmes" onRetry={d.refresh}>{d.message}</ErrorPanel>}

      {d.status === "ready" && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
            <div className="flex min-w-[14rem] flex-1 flex-col gap-2 sm:max-w-md">
              <Label htmlFor="programme-search">Search by programme id or address</Label>
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mid" />
                <Input id="programme-search" name="search" type="search" inputMode="search" autoComplete="off" spellCheck={false} placeholder="1, or 0x…" className="pl-10" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
            <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <Button key={f.id} size="sm" variant={filter === f.id ? "default" : "quiet"} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Button>
              ))}
            </div>
          </div>

          <Coverage total={d.total} shown={d.items.length} floor={d.floor} failed={d.failed} complete={d.complete} />

          {d.total === 0 ? (
            <EmptyState title="No programmes yet" action={<Button asChild><Link href="/create">Create the first programme</Link></Button>}>
              Nobody has created a programme on this contract. A funder fixes a cohort of merchant wallets and a payment policy, deposits the grant, and the page will list it here.
            </EmptyState>
          ) : rows.length === 0 ? (
            <EmptyState title="No programme matches" action={<Button variant="outline" onClick={() => { setQ(""); setFilter("all"); }}>Clear the search</Button>}>
              {d.hasMore ? "Nothing among the programmes read so far matches. Older programmes have not been read yet; load more below." : "Nothing among the programmes read matches that search or status."}
            </EmptyState>
          ) : (
            <ProgrammeList items={rows} now={d.now} />
          )}

          {d.hasMore && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={d.loadMore} disabled={d.loadingMore}>{d.loadingMore ? "Reading older programmes…" : "Read older programmes"}</Button>
            </div>
          )}
          <p className={cn("text-sm text-mid")}>Programme names and descriptions do not exist on the chain, so none are shown; a programme is identified by its id, its funder and its builder.</p>
        </div>
      )}
    </>
  );
}
