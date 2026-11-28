"use client";
import Link from "next/link";
import { Mark } from "@/components/brand/Mark";
import { Coverage } from "@/components/programme/Coverage";
import { ProgrammeList } from "@/components/programme/ProgrammeList";
import { SolvencyCard } from "@/components/programme/SolvencyCard";
import { PageHeader } from "@/components/shell/PageHeader";
import { WalletCard } from "@/components/shell/WalletStatus";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { outstanding, rolesOf } from "@/lib/discovery";
import { fmtAmount } from "@/lib/format";
import { useDiscovery } from "@/lib/useDiscovery";
import { useWallet } from "@/lib/wallet";

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="plate rounded-xl p-5">
      <p className="text-sm text-mid">{label}</p>
      <p className="tnum heading mt-1 text-5xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-mid">{hint}</p>}
    </div>
  );
}

export default function AppOverview() {
  const w = useWallet();
  const d = useDiscovery(w.account);

  const mine = d.status === "ready"
    ? d.items.map((s) => ({ s, roles: rolesOf(s, w.account, d.rosters.get(s.id.toString())) })).filter((x) => x.roles.length > 0)
    : [];
  const count = (r: "funder" | "beneficiary" | "merchant") => mine.filter((x) => x.roles.includes(r)).length;
  const actions = d.status === "ready"
    ? mine.flatMap(({ s, roles }) => {
        const o = outstanding(s, d.now);
        return [
          ...(roles.includes("beneficiary") ? o.claimable.map((c) => ({ s, text: `Claim tier ${c.tier}: ${fmtAmount(c.amount)} earned and waiting for the builder` })) : []),
          ...(roles.includes("funder") ? o.refundable.map((c) => ({ s, text: `Refund tier ${c.tier}: ${fmtAmount(c.amount)} was not earned and can go back to you` })) : []),
        ];
      })
    : [];

  return (
    <>
      <PageHeader title="Your workspace" actions={<Button asChild><Link href="/create">Create a programme</Link></Button>}>
        {w.account ? "The programmes your wallet is part of, and what it can do in each." : "Connect a wallet to see the programmes you fund, build for or take payments in. Everything public is readable without one."}
      </PageHeader>

      <div className="flex flex-col gap-10">
        <div className="lg:hidden"><WalletCard /></div>

        {d.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
        {d.status === "error" && <ErrorPanel title="Could not read the contract" onRetry={d.refresh}>{d.message}</ErrorPanel>}
        {d.status === "loading" && <div aria-busy="true" className="grid gap-4 sm:grid-cols-3"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>}

        {d.status === "ready" && !w.account && (
          <EmptyState title="Connect a wallet to see your programmes" action={<><Button onClick={() => void w.connect()}>Connect wallet</Button><Button asChild variant="outline"><Link href="/programmes">Explore without a wallet</Link></Button></>}>
            Footfall finds your programmes by reading the contract: where your wallet is the funder, the builder paid when milestones are earned, or an enrolled merchant. Nothing is signed to connect.
          </EmptyState>
        )}

        {d.status === "ready" && w.account && (
          <>
            <section aria-labelledby="roles" className="flex flex-col gap-4">
              <h2 id="roles" className="heading text-3xl">Your roles</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <Stat label="Programmes you fund" value={count("funder")} />
                <Stat label="Programmes you build for" value={count("beneficiary")} hint="You are the fixed beneficiary" />
                <Stat label="Programmes you are enrolled in" value={count("merchant")} hint={d.rostersPending > 0 ? "Reading rosters…" : "You are on the merchant roster"} />
              </div>
              <Coverage total={d.total} shown={d.items.length} floor={d.floor} failed={d.failed} complete={d.complete} />
              {d.hasMore && <div><Button variant="outline" size="sm" onClick={d.loadMore} disabled={d.loadingMore}>{d.loadingMore ? "Reading…" : "Read older programmes"}</Button></div>}
            </section>

            <section aria-labelledby="actions" className="flex flex-col gap-4">
              <h2 id="actions" className="heading text-3xl">Needs your attention</h2>
              {actions.length === 0 ? (
                <p className="text-mid" data-empty="actions">Nothing to claim or refund in the programmes read.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {actions.map((a, i) => (
                    <li key={i} className="plate flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
                      <p className="max-w-[62ch]"><b>Programme #{a.s.id.toString()}.</b> {a.text}.</p>
                      <Button asChild size="sm" variant="hivis"><Link href={`/program/${a.s.id}#tiers`}>Open</Link></Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="mine" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="mine" className="heading text-3xl">Your programmes</h2>
                {mine.length > 0 && <Link className="link text-sm" href="/app/programmes">See all</Link>}
              </div>
              <ProgrammeList
                items={mine.slice(0, 5).map((x) => x.s)} now={d.now} account={w.account} rosters={d.rosters} showRoles
                empty={<EmptyState title="Your wallet is not part of any programme read" action={<><Button asChild><Link href="/create">Create a programme</Link></Button><Button asChild variant="outline"><Link href="/programmes">Explore programmes</Link></Button></>}>
                  To appear here a wallet must be a programme&apos;s funder or builder, or be on its merchant roster. A merchant is enrolled by a funder at creation; share your address with them.
                </EmptyState>}
              />
            </section>
          </>
        )}

        <section aria-labelledby="protocol" className="flex flex-col gap-4">
          <h2 id="protocol" className="heading text-3xl">The contract right now</h2>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="plate flex flex-col justify-between gap-2 rounded-xl p-5">
              <p className="text-sm text-mid">Programmes created</p>
              <p className="tnum heading text-6xl">{d.status === "ready" ? d.total : "…"}</p>
              <Link className="link w-fit text-sm" href="/programmes">Explore them</Link>
            </div>
            <SolvencyCard />
          </div>
        </section>
      </div>
    </>
  );
}
