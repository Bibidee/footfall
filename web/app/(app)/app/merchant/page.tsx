"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { StatusBadge } from "@/components/programme/StatusBadge";
import { Coverage } from "@/components/programme/Coverage";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { pooled, rolesOf, statusOf } from "@/lib/discovery";
import { fmtStamp } from "@/lib/format";
import { useDiscovery } from "@/lib/useDiscovery";
import { useWallet } from "@/lib/wallet";

type Merchant = { activated: boolean; firstPaidAt: number; activatedAt: number; paidCount: number };

/** Where this wallet stands in one programme, in words a merchant needs. */
function standing(m: Merchant | undefined, minGap: number) {
  if (!m) return "Reading your status…";
  if (m.activated) return `Activated ${fmtStamp(m.activatedAt)}. Your second payment counted.`;
  if (m.firstPaidAt > 0) return `First payment recorded ${fmtStamp(m.firstPaidAt)}. A repeat payment counts from ${fmtStamp(m.firstPaidAt + minGap)}.`;
  return "No payment yet. Your first paid invoice starts the repeat interval.";
}

export default function MerchantWorkspace() {
  const w = useWallet();
  const d = useDiscovery(w.account);
  const [status, setStatus] = useState<Map<string, Merchant>>(new Map());

  const enrolled = useMemo(
    () => (d.status === "ready" ? d.items.filter((s) => rolesOf(s, w.account, d.rosters.get(s.id.toString())).includes("merchant")) : []),
    [d, w.account],
  );
  useEffect(() => {
    const read = w.read; const account = w.account;
    if (!read || !account || enrolled.length === 0) return;
    let live = true;
    void pooled(enrolled, 6, async (s) => {
      const m = await read.getMerchant(s.id, account);
      return [s.id.toString(), { activated: m.activated, firstPaidAt: Number(m.firstPaidAt), activatedAt: Number(m.activatedAt), paidCount: Number(m.paidCount) }] as const;
    }).then((res) => { if (live) setStatus((prev) => { const n = new Map(prev); for (const r of res) if (r) n.set(r[0], r[1]); return n; }); });
    return () => { live = false; };
  }, [w.read, w.account, enrolled]);

  return (
    <>
      <PageHeader title="Merchant workspace">
        The programmes your wallet is enrolled in. Create a payment request, share its link or QR code, and watch your activation progress.
      </PageHeader>
      {d.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
      {d.status === "error" && <ErrorPanel title="Could not read the contract" onRetry={d.refresh}>{d.message}</ErrorPanel>}
      {d.status === "loading" && <div aria-busy="true" className="grid gap-3"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>}
      {d.status === "ready" && !w.account && (
        <EmptyState title="Connect the wallet a funder enrolled" action={<Button onClick={() => void w.connect()}>Connect wallet</Button>}>
          A merchant is a wallet on a programme&apos;s roster. Connect it to see your programmes and create invoices. Merchants are enrolled by the funder when the programme is created; if you expect to be in one, ask the funder for the programme link.
        </EmptyState>
      )}
      {d.status === "ready" && w.account && (
        <div className="flex flex-col gap-6">
          {w.wrongChain && <Note tone="warn">Your wallet is on another network. Switch to QIE Mainnet before creating invoices.</Note>}
          <Coverage total={d.total} shown={d.items.length} floor={d.floor} failed={d.failed} complete={d.complete} />
          {d.rostersPending > 0 && <p className="text-sm text-mid" role="status">Reading merchant rosters ({d.rostersPending} left)…</p>}
          {enrolled.length === 0 && d.rostersPending === 0 ? (
            <EmptyState title="This wallet is not on a merchant roster in what was read" action={<Button asChild variant="outline"><Link href="/programmes">Explore programmes</Link></Button>}>
              {d.complete ? "Every programme on the contract was read and none has this wallet on its roster." : "None of the programmes read so far has this wallet on its roster; older ones have not all been read."}{" "}
              The roster is fixed when a programme is funded, so a wallet cannot join later. Send your address to the funder of the programme you want to join.
            </EmptyState>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {enrolled.map((s) => {
                const st = statusOf(s, d.now);
                return (
                  <li key={s.id.toString()} className="plate flex flex-col gap-4 rounded-xl p-5" data-programme={s.id.toString()}>
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="heading text-4xl">Programme #{s.id.toString()}</h2>
                      <StatusBadge status={st} />
                    </div>
                    <p className="text-[0.9375rem]">{standing(status.get(s.id.toString()), s.minGap)}</p>
                    <div className="mt-auto flex flex-wrap gap-2">
                      <Button asChild><Link href={`/program/${s.id}/merchant`}>Open merchant console</Link></Button>
                      <Button asChild variant="quiet"><Link href={`/program/${s.id}`}>Programme dashboard</Link></Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
