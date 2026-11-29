"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FileChecker } from "@/components/report/FileChecker";
import { Coverage } from "@/components/programme/Coverage";
import { StatusBadge } from "@/components/programme/StatusBadge";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorPanel, Note } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { statusOf } from "@/lib/discovery";
import { fmtAmount, short } from "@/lib/format";
import { useDiscovery } from "@/lib/useDiscovery";

/** Evidence and reports: every programme's public report, and a checker for an evidence file somebody has sent. */
export default function ReportsPage() {
  const d = useDiscovery();
  const [n, setN] = useState("");
  const go = useMemo(() => (/^[1-9]\d{0,9}$/.test(n.trim()) ? `/program/${n.trim()}/report` : undefined), [n]);
  return (
    <>
      <PageHeader title="Evidence and reports">
        Every programme has a public evidence report: its terms, the policy hash recomputed, the money, each merchant&apos;s activation record and the payments behind it, with exports. Open one, or check an evidence file you were sent.
      </PageHeader>

      <div className="flex flex-col gap-14">
        <section aria-labelledby="open" className="flex flex-col gap-5">
          <h2 id="open" className="heading text-3xl md:text-4xl">Open a programme&apos;s report</h2>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (go) window.location.assign(go); }}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="report-id">Programme number</Label>
              <Input id="report-id" name="programme" inputMode="numeric" autoComplete="off" placeholder="1" className="w-40" value={n} onChange={(e) => setN(e.target.value)} />
            </div>
            <Button type="submit" disabled={!go}>Open the report</Button>
          </form>

          {d.status === "unconfigured" && <Note tone="warn">No Footfall contract is configured for this build.</Note>}
          {d.status === "loading" && <div className="grid gap-3" aria-busy="true" aria-label="Reading programmes from the chain"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>}
          {d.status === "error" && <ErrorPanel title="Could not list programmes" onRetry={d.refresh}>{d.message}</ErrorPanel>}
          {d.status === "ready" && (
            <>
              <Coverage total={d.total} shown={d.items.length} floor={d.floor} failed={d.failed} complete={d.complete} />
              {d.items.length === 0 ? <p className="text-sm text-mid">There are no programmes on this contract yet.</p> : (
                <ul className="plate divide-y divide-rule rounded-xl" data-reports-list>
                  {d.items.map((s) => (
                    <li key={s.id.toString()} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 text-sm">
                      <span className="heading text-2xl">#{s.id.toString()}</span>
                      <StatusBadge status={statusOf(s, d.now)} />
                      <span className="text-mid">{s.activatedCount} of {s.rosterSize} activated</span>
                      <span className="tnum text-mid">{fmtAmount(s.deposited)} committed</span>
                      <span translate="no" className="font-mono text-xs text-mid">{short(s.funder)} → {short(s.beneficiary)}</span>
                      <Link className="link ml-auto inline-flex min-h-10 items-center" href={`/program/${s.id}/report`} data-report-link>Open the report</Link>
                    </li>
                  ))}
                </ul>
              )}
              {d.hasMore && <div><Button variant="outline" onClick={d.loadMore} disabled={d.loadingMore}>{d.loadingMore ? "Reading older programmes…" : "Read older programmes"}</Button></div>}
            </>
          )}
        </section>

        <section aria-labelledby="check" className="flex flex-col gap-5">
          <div>
            <h2 id="check" className="heading text-3xl md:text-4xl">Check an evidence file</h2>
            <p className="mt-2 max-w-[70ch] text-sm text-mid">
              Somebody sent you a programme&apos;s JSON evidence file. This recomputes its policy hash from the terms and roster it contains, checks that its money adds up, and can compare it with what the contract stores now. The file is read in your browser and goes nowhere. A file that passes is consistent and, once compared, matches the chain; it still shows nothing the contract does not.
            </p>
          </div>
          <FileChecker />
        </section>
      </div>
    </>
  );
}
