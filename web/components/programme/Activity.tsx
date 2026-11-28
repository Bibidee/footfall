"use client";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TOKEN_SYMBOL, txUrl } from "@/lib/config";
import type { EventRow, HistoryInfo } from "@/lib/data";
import { fmtStamp, short, fmtAmount } from "@/lib/format";
import { cn } from "@/lib/utils";

export function describe(e: EventRow): string {
  const a = e.args as Record<string, any>;
  const amt = (x: unknown) => `${fmtAmount(x as bigint)}`;
  switch (e.name) {
    case "ProgramCreated": return "Programme created and funded";
    case "InvoicePaid": return `Invoice #${a.invoiceId} paid by ${short(a.payer)}: ${amt(a.amount)} to ${short(a.merchant)}`;
    case "MerchantActivated": return `${short(a.merchant)} activated (${a.activatedCount} activated so far)`;
    case "TierEarned": return `Tier ${a.tier} earned at ${a.activatedCount} activated wallets`;
    case "Claimed": return `Tier ${a.tier} claimed: ${amt(a.amount)} paid to the builder`;
    case "Refunded": return `Tier ${a.tier} refunded: ${amt(a.amount)} returned to the funder`;
    default: return e.name;
  }
}

/** Each kind of event keeps the light it has everywhere else: orange payments, ringed jade activations, yellow earned money, dashed what went back. */
function EventMark({ name }: { name: string }) {
  const cls =
    name === "InvoicePaid" ? "bg-led shadow-[0_0_6px_1px_rgba(255,90,31,0.55)]"
    : name === "MerchantActivated" ? "bg-go shadow-[0_0_0_2px_#fff,0_0_0_3.5px_var(--go)]"
    : name === "TierEarned" || name === "Claimed" ? "bg-hivis border-[1.5px] border-ink"
    : name === "Refunded" ? "border-[1.5px] border-dashed border-edge bg-paper"
    : "border-[1.5px] border-ink";
  return <span aria-hidden className={cn("mx-[3px] mt-[0.3125rem] inline-block size-2.5 shrink-0 rounded-full", cls)} />;
}

/**
 * The programme's payments, activations, tiers, claims and refunds, newest first, each linked to its transaction.
 * (Invoice creation is not listed: it is unbounded and says nothing about money moving.)
 */
export function Activity({ events, history }: { events: EventRow[]; history: HistoryInfo }) {
  const [all, setAll] = useState(false);
  const list = events.slice().reverse();
  const shown = all ? list : list.slice(0, 12);
  // Skip rendering off-screen rows only when the list is genuinely long.
  const long = shown.length > 40;
  return (
    <div>
      {history.status === "loading" && events.length === 0 && (
        <p className="border-t border-rule py-6 text-mid" aria-busy="true">Reading the programme's events…</p>
      )}
      {history.status === "unavailable" && <p className="border-y border-rule py-6 text-mid">{history.note}</p>}
      {history.status === "ready" && list.length === 0 && <p className="border-y border-rule py-6 text-mid">No events yet.</p>}
      <ol className="border-t border-rule">
        {shown.map((e) => (
          <li key={`${e.tx}-${e.logIndex}`} className={cn("grid gap-x-6 gap-y-0.5 border-b border-rule py-2.5 text-sm md:grid-cols-[9rem_1fr_auto]", long && "[contain-intrinsic-size:auto_44px] [content-visibility:auto]")}>
            <span className="font-mono text-xs text-mid">{e.time ? fmtStamp(e.time) : `block ${e.block}`}</span>
            <span className="flex items-start gap-2.5"><EventMark name={e.name} /><span>{describe(e)}</span></span>
            <a className="link inline-flex items-center gap-1" href={txUrl(e.tx)} target="_blank" rel="noreferrer">
              Transaction <ArrowUpRight className="size-3.5" aria-hidden /><span className="sr-only"> for {e.name}</span>
            </a>
          </li>
        ))}
      </ol>
      {list.length > 12 && (
        <Button variant="quiet" size="sm" className="mt-3" onClick={() => setAll((x) => !x)}>
          {all ? "Show fewer events" : `Show all ${list.length} events`}
        </Button>
      )}
      {history.status === "ready" && history.note && <p className="mt-3 text-sm text-mid">{history.note}</p>}
    </div>
  );
}
