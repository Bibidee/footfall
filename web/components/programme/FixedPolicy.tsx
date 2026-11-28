import type { ReactNode } from "react";
import { Addr } from "@/components/ui/addr";
import { CopyButton } from "@/components/ui/copy-button";
import { EXPLORER, FOOTFALL_ADDRESS, TOKEN_SYMBOL } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtDuration, fmtStamp, fmtToken, fmtAmount } from "@/lib/format";

/** The immutable terms, exactly as stored on-chain. The hash identifies them; the stored terms are authoritative. */
export function FixedPolicy({ v, hash = true }: { v: ProgramView; /** Show the policy hash and the line about recomputing it (the dashboard's policy tab shows both with a real check instead). */ hash?: boolean }) {
  const t = v.program.terms;
  const rows: [string, ReactNode][] = [
    ["Funder", <Addr key="f" a={t.funder} />],
    ["Builder (beneficiary)", <Addr key="b" a={t.beneficiary} />],
    ["Window", `${fmtStamp(t.start)} to ${fmtStamp(t.end)}`],
    ["Enrolled wallets", String(v.program.rosterSize)],
    ["Minimum per invoice", `${fmtAmount(t.minAmount)}`],
    ["Repeat interval", fmtDuration(Number(t.minGap))],
    ["Tier 1", `${t.threshold1} activated wallets pay ${fmtAmount(t.amount1)}`],
    ["Tier 2", `${t.threshold2} activated wallets pay ${fmtAmount(t.amount2)}`],
  ];
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid gap-x-10 border-t border-rule md:grid-cols-2">
        {rows.map(([k, val]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5 text-sm">
            <dt className="text-mid">{k}</dt>
            <dd className="text-right">{val}</dd>
          </div>
        ))}
      </dl>
      {hash && <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">
          <span className="text-mid">Policy hash </span>
          <span className="font-mono text-xs break-all">{v.program.policyHash}</span>
        </p>
        <CopyButton value={v.program.policyHash} label="Copy hash" />
      </div>}
      {hash && FOOTFALL_ADDRESS && (
        <p className="text-sm text-mid">
          Recompute it from the stored terms and roster with the encoding in the repository docs, or read the verified contract on the{" "}
          <a className="link" href={`${EXPLORER}/address/${FOOTFALL_ADDRESS}?tab=contract`} target="_blank" rel="noreferrer">explorer</a>.
        </p>
      )}
    </div>
  );
}
