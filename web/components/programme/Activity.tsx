"use client";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TOKEN_SYMBOL, txUrl } from "@/lib/config";
import type { EventRow, HistoryInfo } from "@/lib/data";
import { fmtStamp, fmtToken, short, fmtAmount } from "@/lib/format";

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
        <p className="border-t border-ink py-6 text-mid" aria-busy="true">Reading the programme's events…</p>
      )}
      {history.status === "unavailable" && <p className="border-y border-ink py-6 text-mid">{history.note}</p>}
      {history.status === "ready" && list.length === 0 && <p className="border-y border-ink py-6 text-mid">No events yet.</p>}
      <ol className="border-t border-ink">
        {shown.map((e) => (
          <li key={`${e.tx}-${e.logIndex}`} className={`grid gap-x-6 gap-y-0.5 border-b border-rule py-2.5 text-sm md:grid-cols-[9rem_1fr_auto]${long ? " [contain-intrinsic-size:auto_44px] [content-visibility:auto]" : ""}`}>
            <span className="font-mono text-xs text-mid">{e.time ? fmtStamp(e.time) : `block ${e.block}`}</span>
            <span>{describe(e)}</span>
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
