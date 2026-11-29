"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { analyse } from "@/lib/analytics";
import { chain, TOKEN_SYMBOL } from "@/lib/config";
import { chainNowOf, type ProgramView } from "@/lib/data";
import { fmtAmount, fmtDuration, fmtStamp } from "@/lib/format";
import { statusOf } from "@/lib/discovery";

/** A plain-text account of the programme, readable on its own: terms, state, money and what the figures do and do not show. */
export function summaryText(v: ProgramView, now: number, origin: string): string {
  const t = v.program.terms;
  const a = analyse(v, now);
  const e = v.escrow;
  const status = statusOf({ start: v.start, end: v.end }, now);
  const line = (k: string, x: string) => `${k}: ${x}`;
  return [
    `Footfall programme #${v.id} on ${chain.name} (chain ${chain.id})`,
    origin ? `Link: ${origin}/program/${v.id}` : "",
    "",
    "TERMS (fixed on-chain)",
    line("Funder", t.funder), line("Builder", t.beneficiary),
    line("Window", `${fmtStamp(t.start)} to ${fmtStamp(t.end)}`),
    line("Cohort", `${v.program.rosterSize} enrolled wallets`),
    line("Minimum invoice", fmtAmount(t.minAmount)), line("Repeat interval", fmtDuration(Number(t.minGap))),
    line("Tier 1", `${t.threshold1} activated wallets, ${fmtAmount(t.amount1)}`), line("Tier 2", `${t.threshold2} activated wallets, ${fmtAmount(t.amount2)}`),
    line("Policy hash", v.program.policyHash),
    "",
    `STATE at chain time ${fmtStamp(now)}`,
    line("Status", status),
    line("Activated wallets", `${v.program.activatedCount} of ${v.program.rosterSize} (${a.by["activation-rate"].value})`),
    line("Deposited", fmtAmount(e.deposited)), line("Earned, unclaimed", fmtAmount(e.earned)), line("Claimed", fmtAmount(e.claimed)), line("Locked", fmtAmount(e.locked)), line("Refunded", fmtAmount(e.refunded)),
    "",
    "PAYMENTS",
    line("Programme payments (paid invoices)", a.by["total-payments"].value ?? ""),
    line("Qualifying activation payments", a.by["qualifying-payments"].value ?? ""),
    line("Additional payments", a.by["additional-payments"].value ?? ""),
    line("Gross payment volume", `${a.by["gross-volume"].value}${a.payments.complete ? "" : " (lower bound: history incomplete)"}`),
    line("Distinct payer wallets", `${a.by["distinct-payers"].value}${a.payments.complete ? "" : " (lower bound: history incomplete)"}`),
    "",
    v.rehearsal ? "NOTE: the repeat interval is under a day, so this is a rehearsal and not a pilot." : "",
    `NOTE: wallet activation means two qualifying payments a set time apart to an enrolled wallet in ${TOKEN_SYMBOL}. It does not show unique customers, genuine sales or independence between payers.`,
  ].filter((x, i, all) => x !== "" || all[i - 1] !== "").join("\n");
}

export function ReportsTab({ v }: { v: ProgramView }) {
  const now = chainNowOf(v);
  const text = useMemo(() => summaryText(v, now, typeof window === "undefined" ? "" : window.location.origin), [v, now]);
  return (
    <div className="flex flex-col gap-6" data-reports>
      <section aria-labelledby="r-evidence" className="plate flex flex-col gap-3 rounded-xl p-5">
        <h2 id="r-evidence" className="heading text-3xl md:text-4xl">Evidence report</h2>
        <p className="max-w-[66ch] text-sm text-mid">The full public report for this programme: the terms and the policy hash recomputed, the money, every merchant&apos;s activation record with the payments behind it, the integrity observations and how complete the data is. Exports as JSON and CSV, and prints.</p>
        <div><Button asChild><Link href={`/program/${v.id}/report`} data-testid="open-evidence-report">Open the evidence report</Link></Button></div>
      </section>
      <div>
        <h2 className="heading text-3xl md:text-4xl">Programme summary</h2>
        <p className="mt-2 max-w-[66ch] text-sm text-mid">The terms, the state and the payment figures as plain text, read from the chain just now. Copy it into a document or a message.</p>
      </div>
      <div className="flex flex-wrap gap-3"><CopyButton value={text} label="Copy summary" variant="outline" /></div>
      <pre className="plate max-w-full overflow-x-auto rounded-xl p-5 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap" data-report-text tabIndex={0} aria-label="Programme summary text">{text}</pre>
    </div>
  );
}
