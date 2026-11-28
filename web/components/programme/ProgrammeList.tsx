"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Address } from "viem";
import { CohortPads } from "@/components/programme/CohortPads";
import { settlementNote, StatusBadge } from "@/components/programme/StatusBadge";
import { Button } from "@/components/ui/button";
import { TOKEN_SYMBOL } from "@/lib/config";
import { outstanding, rolesOf, statusOf, type ProgrammeSummary, type Role } from "@/lib/discovery";
import { fmtAmount, fmtDuration, fmtStamp, fmtToken, short } from "@/lib/format";
import { cn } from "@/lib/utils";

const ROLE_TEXT: Record<Role, string> = { funder: "Funder", beneficiary: "Builder", merchant: "Merchant" };

function Roles({ roles }: { roles: Role[] }) {
  if (roles.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {roles.map((r) => <span key={r} className="silk rounded-full border border-edge px-2 py-0.5 text-ink">{ROLE_TEXT[r]}</span>)}
    </span>
  );
}

const addr = (a: Address) => <span translate="no" className="font-mono text-[0.8125rem]">{short(a)}</span>;
const earnedOf = (s: ProgrammeSummary) => s.earned + s.claimed;

/** Programme rows: a table from 1280 px up, cards below that (two across on a tablet). Eight columns do not fit in the 976 px a 1024 px laptop leaves, so the table starts where it does fit and scrolls inside its own box rather than widening the page. Each programme links to its dashboard; with a wallet it also says what the wallet is and what it can do. */
export function ProgrammeList({
  items, now, account, rosters, empty, showRoles = false,
}: {
  items: readonly ProgrammeSummary[]; now: number; account?: string; rosters?: Map<string, readonly Address[]>; empty?: React.ReactNode; showRoles?: boolean;
}) {
  if (items.length === 0) return <>{empty}</>;
  const meta = (s: ProgrammeSummary) => {
    const roles = showRoles ? rolesOf(s, account, rosters?.get(s.id.toString())) : [];
    const out = outstanding(s, now);
    const actions: string[] = [];
    if (roles.includes("beneficiary") && out.claimable.length) actions.push(`Claim ${fmtAmount(out.claimable.reduce((a, c) => a + c.amount, 0n))}`);
    if (roles.includes("funder") && out.refundable.length) actions.push(`Refund ${fmtAmount(out.refundable.reduce((a, c) => a + c.amount, 0n))}`);
    return { roles, actions, status: statusOf(s, now), note: settlementNote(s, now) };
  };
  return (
    <>
      <div className="hidden overflow-x-auto xl:block">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">Programmes on the Footfall contract, newest first</caption>
        <thead>
          <tr className="border-b border-ink/70 text-mid">
            {["Programme", "Status", "Funder and builder", "Cohort", "Committed", "Earned", "Window", ""].map((h) => (
              <th key={h || "go"} scope="col" className="pr-4 pb-2 text-sm font-medium last:pr-0">{h || <span className="sr-only">Open</span>}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((s) => {
            const m = meta(s);
            return (
              <tr key={s.id.toString()} className="border-b border-rule align-top" data-programme={s.id.toString()}>
                <th scope="row" className="py-4 pr-4 text-left font-normal">
                  <Link href={`/program/${s.id}`} className="heading text-3xl underline decoration-led decoration-2 underline-offset-4 hover:decoration-[3px]">#{s.id.toString()}</Link>
                  <div className="mt-1.5"><Roles roles={m.roles} /></div>
                </th>
                <td className="py-4 pr-4"><StatusBadge status={m.status} />{m.note && <p className="mt-1 text-xs text-mid">{m.note}</p>}</td>
                <td className="py-4 pr-4"><div className="flex flex-col gap-1"><span><span className="text-mid">From </span>{addr(s.funder)}</span><span><span className="text-mid">To </span>{addr(s.beneficiary)}</span></div></td>
                <td className="py-4 pr-4"><CohortPads activated={s.activatedCount} roster={s.rosterSize} /></td>
                <td className="tnum py-4 pr-4">{fmtToken(s.deposited)} <span className="text-xs text-mid">{TOKEN_SYMBOL}</span></td>
                <td className="tnum py-4 pr-4">{fmtToken(earnedOf(s))} <span className="text-xs text-mid">{TOKEN_SYMBOL}</span></td>
                <td className="py-4 pr-4 text-xs text-mid"><span className="block">{fmtStamp(s.start)}</span><span className="block">to {fmtStamp(s.end)}</span><span className="block text-ink">{fmtDuration(s.end - s.start)}</span></td>
                <td className="py-4 text-right">
                  <div className="flex flex-col items-end gap-2">
                    {m.actions.map((a) => <Button key={a} asChild size="sm" variant="hivis"><Link href={`/program/${s.id}#tiers`}>{a}</Link></Button>)}
                    <Button asChild size="sm" variant="quiet"><Link href={`/program/${s.id}`}>Open <ArrowRight aria-hidden /></Link></Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      <ul className="grid gap-4 md:grid-cols-2 xl:hidden">
        {items.map((s) => {
          const m = meta(s);
          return (
            <li key={s.id.toString()} className="plate flex flex-col gap-4 rounded-xl p-4" data-programme={s.id.toString()}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/program/${s.id}`} className="heading text-4xl underline decoration-led decoration-2 underline-offset-4">#{s.id.toString()}</Link>
                  <div className="mt-2"><Roles roles={m.roles} /></div>
                </div>
                <div className="text-right"><StatusBadge status={m.status} className="justify-end" />{m.note && <p className="mt-1 text-xs text-mid">{m.note}</p>}</div>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div><dt className="text-mid">Committed</dt><dd className="tnum font-semibold">{fmtAmount(s.deposited)}</dd></div>
                <div><dt className="text-mid">Earned</dt><dd className="tnum font-semibold">{fmtAmount(earnedOf(s))}</dd></div>
                <div><dt className="text-mid">Cohort</dt><dd><CohortPads activated={s.activatedCount} roster={s.rosterSize} /></dd></div>
                <div><dt className="text-mid">Window</dt><dd>{fmtDuration(s.end - s.start)}<span className="block text-xs text-mid">to {fmtStamp(s.end)}</span></dd></div>
                <div className="col-span-2"><dt className="text-mid">Funder and builder</dt><dd className="flex flex-wrap gap-x-4">{addr(s.funder)}<span aria-hidden className="text-mid">to</span>{addr(s.beneficiary)}</dd></div>
              </dl>
              <div className={cn("flex flex-wrap gap-2")}>
                {m.actions.map((a) => <Button key={a} asChild size="sm" variant="hivis"><Link href={`/program/${s.id}#tiers`}>{a}</Link></Button>)}
                <Button asChild size="sm" variant="quiet"><Link href={`/program/${s.id}`}>Open the dashboard <ArrowRight aria-hidden /></Link></Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
