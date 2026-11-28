"use client";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNetCheck } from "@/components/shell/common";
import { cn } from "@/lib/utils";

/** This build's configuration, checked against what the chain itself reports: RPC network, contract code, settlement token, token decimals, environment. */
export function NetCheckCard({ className }: { className?: string }) {
  const { result, run } = useNetCheck();
  return (
    <section aria-label="Live configuration check" data-netcheck className={cn("plate flex flex-col gap-4 rounded-xl p-5", className)}>
      {!result ? <p className="text-sm text-mid" aria-busy="true">Checking the RPC, the contract and the token…</p> : (
        <>
          <ul className="flex flex-col divide-y divide-rule">
            {result.checks.map((c) => (
              <li key={c.id} data-check={c.id} data-ok={c.ok === undefined ? "unknown" : c.ok ? "yes" : "no"} className="flex items-start gap-3 py-2.5">
                <span aria-hidden className="led mt-1.5" data-kind={c.ok === undefined ? "off" : c.ok ? "go" : undefined} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{c.label} <span className="sr-only">{c.ok === undefined ? "(could not be checked)" : c.ok ? "(passed)" : "(failed)"}</span></p>
                  <p className={cn("break-words text-sm", c.ok === false ? "text-alarm" : "text-mid")}>{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-mid">Checked {new Date(result.at).toLocaleTimeString()} in {result.ms} ms, from your browser, against the RPC this page reads from. A check that could not be made is shown as unknown, never as passed.</p>
            <Button variant="quiet" size="sm" onClick={run}><RefreshCw aria-hidden /> Check again</Button>
          </div>
        </>
      )}
    </section>
  );
}
