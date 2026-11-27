"use client";
import { fmtDuration, fmtTime, fmtToken } from "../lib/format";
import { TOKEN_SYMBOL } from "../lib/config";
import type { ProgramView } from "../lib/data";
import { Addr, Badge } from "./ui";

export function programStatus(v: ProgramView): { label: string; tone: "accent" | "grey" | "warn" } {
  if (v.now < v.program.terms.start) return { label: "Not started", tone: "grey" };
  if (v.now >= v.program.terms.end) return { label: "Ended", tone: "grey" };
  return { label: "Active", tone: "accent" };
}

export function PolicyHeader({ v }: { v: ProgramView }) {
  const t = v.program.terms;
  const s = programStatus(v);
  const rows: [string, React.ReactNode][] = [
    ["Funder", <Addr key="f" a={t.funder} />],
    ["Builder (beneficiary)", <Addr key="b" a={t.beneficiary} />],
    ["Window", `${fmtTime(t.start)} → ${fmtTime(t.end)}`],
    ["Minimum per invoice", `${fmtToken(t.minAmount)} ${TOKEN_SYMBOL}`],
    ["Repeat interval", fmtDuration(Number(t.minGap))],
    ["Tiers", `${t.threshold1} wallets → ${fmtToken(t.amount1)}; ${t.threshold2} wallets → ${fmtToken(t.amount2)} ${TOKEN_SYMBOL}`],
  ];
  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Fixed policy · programme #{v.id.toString()}</h2>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        {rows.map(([k, val]) => (<div key={k} className="flex justify-between gap-3 border-b border-rule/60 py-1.5"><dt className="text-mute">{k}</dt><dd className="text-right">{val}</dd></div>))}
      </dl>
      <p className="break-all text-xs text-mute">Policy hash <span className="mono text-ink">{v.program.policyHash}</span></p>
    </div>
  );
}
