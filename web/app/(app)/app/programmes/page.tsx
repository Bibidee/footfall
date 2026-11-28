"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Coverage } from "@/components/programme/Coverage";
import { ProgrammeList } from "@/components/programme/ProgrammeList";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { rolesOf, statusOf, type Role, type Status } from "@/lib/discovery";
import { useDiscovery } from "@/lib/useDiscovery";
import { useWallet } from "@/lib/wallet";

const ROLES: { id: "all" | Role; label: string }[] = [{ id: "all", label: "Any role" }, { id: "funder", label: "Funder" }, { id: "beneficiary", label: "Builder" }, { id: "merchant", label: "Merchant" }];
const STATUSES: { id: "all" | Status; label: string }[] = [{ id: "all", label: "Any status" }, { id: "active", label: "Active" }, { id: "upcoming", label: "Upcoming" }, { id: "concluded", label: "Concluded" }];

export default function MyProgrammes() {
  const w = useWallet();
  const d = useDiscovery(w.account);
  const [role, setRole] = useState<"all" | Role>("all");
  const [status, setStatus] = useState<"all" | Status>("all");
  const rows = useMemo(() => {
    if (d.status !== "ready") return [];
    return d.items.filter((s) => {
      const roles = rolesOf(s, w.account, d.rosters.get(s.id.toString()));
      return roles.length > 0 && (role === "all" || roles.includes(role)) && (status === "all" || statusOf(s, d.now) === status);
    });
  }, [d, w.account, role, status]);

  return (
    <>
      <PageHeader title="My programmes" actions={<Button asChild><Link href="/create">Create a programme</Link></Button>}>
        Programmes where your connected wallet is the funder, the builder who is paid when milestones are earned, or an enrolled merchant.
      </PageHeader>
      {d.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
      {d.status === "error" && <ErrorPanel title="Could not read the contract" onRetry={d.refresh}>{d.message}</ErrorPanel>}
      {d.status === "loading" && <div aria-busy="true" className="grid gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {d.status === "ready" && !w.account && (
        <EmptyState title="Connect a wallet to see your programmes" action={<><Button onClick={() => void w.connect()}>Connect wallet</Button><Button asChild variant="outline"><Link href="/programmes">Explore without a wallet</Link></Button></>}>
          Your programmes are found by reading the contract for your address, so a wallet connection is needed. Nothing is signed to connect.
        </EmptyState>
      )}
      {d.status === "ready" && w.account && (
        <div className="flex flex-col gap-6">
          {w.wrongChain && <Note tone="warn">Your wallet is on another network. Programmes are read from {`QIE Mainnet`} regardless; switch networks to claim, refund or invoice.</Note>}
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <div role="group" aria-label="Filter by role" className="flex flex-wrap gap-2">
              {ROLES.map((f) => <Button key={f.id} size="sm" variant={role === f.id ? "default" : "quiet"} aria-pressed={role === f.id} onClick={() => setRole(f.id)}>{f.label}</Button>)}
            </div>
            <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
              {STATUSES.map((f) => <Button key={f.id} size="sm" variant={status === f.id ? "default" : "quiet"} aria-pressed={status === f.id} onClick={() => setStatus(f.id)}>{f.label}</Button>)}
            </div>
          </div>
          <Coverage total={d.total} shown={d.items.length} floor={d.floor} failed={d.failed} complete={d.complete} />
          {d.rostersPending > 0 && <p className="text-sm text-mid" role="status">Reading merchant rosters ({d.rostersPending} left); merchant roles appear as they are read.</p>}
          <ProgrammeList
            items={rows} now={d.now} account={w.account} rosters={d.rosters} showRoles
            empty={<EmptyState title="No programme of yours in what was read" action={<><Button asChild><Link href="/create">Create a programme</Link></Button><Button asChild variant="outline"><Link href="/programmes">Explore programmes</Link></Button></>}>
              {d.complete ? "Every programme on the contract was read and your wallet is not part of any of them." : "Among the programmes read so far, none involves your wallet. Older programmes have not all been read; use “Read older programmes” below."}
            </EmptyState>}
          />
          {d.hasMore && <div className="flex justify-center"><Button variant="outline" onClick={d.loadMore} disabled={d.loadingMore}>{d.loadingMore ? "Reading older programmes…" : "Read older programmes"}</Button></div>}
        </div>
      )}
    </>
  );
}
