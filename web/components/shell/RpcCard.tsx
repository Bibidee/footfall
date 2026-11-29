"use client";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { RPC_URLS, chain } from "@/lib/config";
import { crossCheck, endpointsFor, type CrossCheck } from "@/lib/rpc";
import { cn } from "@/lib/utils";

const host = (u: string) => { try { return new URL(u).host; } catch { return u; } };
const LABEL = { agreed: "Agree", "single-source": "One node only", disagree: "Disagree", unavailable: "Unavailable" } as const;

/**
 * The nodes this page reads from, asked now: each must be on the chain this build is for, and all of them are asked for the same block's
 * hash, so a node that is on another chain, far behind or telling a different story shows here before it can matter.
 */
export function RpcCard({ className }: { className?: string }) {
  const [res, setRes] = useState<CrossCheck<null>>();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    const r = await crossCheck(endpointsFor(RPC_URLS, chain).raw, chain.id, async () => null);
    setRes(r);
    setBusy(false);
  }, []);
  useEffect(() => { void run(); }, [run]);
  return (
    <section aria-label="RPC nodes" data-rpc className={cn("plate flex flex-col gap-4 rounded-xl p-5", className)}>
      {!res ? <p className="text-sm text-mid" aria-busy="true">Asking {RPC_URLS.length} node{RPC_URLS.length === 1 ? "" : "s"}…</p> : (
        <>
          <ul className="flex flex-col divide-y divide-rule" data-rpc-nodes>
            {res.sources.map((s, i) => (
              <li key={s.url} data-node={host(s.url)} data-ok={s.ok ? "yes" : "no"} className="flex items-start gap-3 py-2.5">
                <span aria-hidden className="led mt-1.5" data-kind={s.ok ? "go" : undefined} />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{host(s.url)} <span className="font-normal text-mid">{i === 0 ? "(configured first)" : "(fallback)"}</span> <span className="sr-only">{s.ok ? "(answered)" : "(did not answer)"}</span></p>
                  <p className={cn("break-words", s.ok ? "text-mid" : "text-alarm")}>
                    {s.ok ? <>Chain {s.chainId}, block {s.head?.toString()}, answered in {s.ms} ms{s.blockHash ? <>; block hash <span className="font-mono text-xs">{s.blockHash.slice(0, 12)}…</span></> : null}.</> : s.problem}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-[70ch] text-xs text-mid" data-rpc-agreement={res.agreement}><b>{LABEL[res.agreement]}.</b> {res.note}{res.block !== undefined ? ` Compared at block ${res.block.toString()}.` : ""} A node on another chain is never used, a node far behind the others is not allowed to answer, and a failed read is an error, never an empty answer.</p>
            <Button variant="quiet" size="sm" onClick={() => void run()} disabled={busy}><RefreshCw aria-hidden className={cn(busy && "motion-safe:animate-spin")} /> Check again</Button>
          </div>
        </>
      )}
    </section>
  );
}
