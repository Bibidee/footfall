"use client";
import { useState } from "react";
import { ExposurePanel, SensitivityTable } from "@/components/programme/ExposurePanel";
import { SolvencyCard } from "@/components/programme/SolvencyCard";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Note } from "@/components/ui/states";
import { ConsentPanel } from "./ConsentPanel";
import { GetQusdc } from "./GetQusdc";
import { chain, EXPLORER, FOOTFALL_ADDRESS, TOKEN_SYMBOL } from "@/lib/config";
import { fmtAmount, fmtDuration, fmtNative, short } from "@/lib/format";
import { lookupFailed, lookupQieId } from "@/lib/qieid";
import type { useFundingReadiness } from "@/lib/useFunding";
import { useWallet } from "@/lib/wallet";
import type { AckId, Draft, Evaluation } from "@/lib/wizard";
import { cn } from "@/lib/utils";

const utc = (sec: number) => new Date(sec * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const local = (sec: number) => new Date(sec * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export const ACK_TEXT: Record<AckId, (ev: Evaluation) => string> = {
  terms: (ev) => `I understand that the terms and the cohort cannot change once the programme is created, and that ${ev.call ? fmtAmount(ev.call.total) : "the whole grant"} leaves my wallet when I fund.`,
  consent: () => "I listed these wallets myself. Footfall cannot verify that they belong to the merchants I mean or that those merchants agreed, and I have their agreement to a public roster and public payment amounts.",
  collusion: () => "I understand that two payments from wallets outside the cohort, the funder and the builder activate a merchant. The contract cannot tell genuine customers from people who control the cohort, and it cannot see payments that are reimbursed elsewhere.",
  rehearsal: () => "This is a rehearsal, not a pilot. I will say so wherever I show it, and keep it out of any traction claim.",
  exposure: () => "I have read what the reward terms expose, and I accept the terms as they are.",
};

type Row = { ok: boolean | undefined; label: string; detail: string };

/** One line of the readiness checklist: a lit LED when satisfied, an orange one when it needs attention, a dark one when it cannot be known yet. */
function Check({ row }: { row: Row }) {
  return (
    <li className="flex items-start gap-3 py-2.5" data-ready={row.ok === undefined ? "unknown" : row.ok ? "yes" : "no"}>
      <span aria-hidden className="led mt-1.5" data-kind={row.ok === undefined ? "off" : row.ok ? "go" : undefined} />
      <div className="min-w-0">
        <p className="text-sm font-semibold">{row.label} <span className="sr-only">{row.ok === undefined ? "(not known yet)" : row.ok ? "(ready)" : "(needs attention)"}</span></p>
        <p className="text-sm text-mid">{row.detail}</p>
      </div>
    </li>
  );
}

export function StageReview({ draft, ev, readiness, balance, allowance, termsKey, onAck }: {
  draft: Draft; ev: Evaluation; readiness: ReturnType<typeof useFundingReadiness>; balance?: bigint; allowance?: bigint; termsKey: string; onAck: (id: AckId, on: boolean) => void;
}) {
  const w = useWallet();
  const call = ev.call;
  const total = call?.total ?? 0n;
  const [names, setNames] = useState<Record<string, { name: string | null; failed: boolean }>>();
  const [looking, setLooking] = useState(false);
  const [stamp, setStamp] = useState<{ at: number; ms: number }>();
  const symbol = chain.nativeCurrency.symbol;

  const lookupAll = async () => {
    if (!call) return;
    setLooking(true);
    const t0 = Date.now();
    const out: Record<string, { name: string | null; failed: boolean }> = {};
    await Promise.all(call.roster.map(async (a) => { const name = await lookupQieId(a); out[a.toLowerCase()] = { name, failed: lookupFailed(a) }; }));
    setNames(out); setStamp({ at: Date.now(), ms: Date.now() - t0 }); setLooking(false);
  };

  const rows: Row[] = [
    { ok: !!w.account, label: "Wallet connected", detail: w.account ? `${short(w.account)} is the funder.` : "Connect the wallet that will pay for the programme." },
    { ok: w.account ? !w.wrongChain : undefined, label: `On ${chain.name}`, detail: w.account ? (w.wrongChain ? `Your wallet is on chain ${w.walletChainId ?? "?"}; Footfall needs chain ${chain.id}.` : `Chain ${chain.id}.`) : "Checked once a wallet is connected." },
    { ok: balance === undefined ? undefined : balance >= total, label: `${TOKEN_SYMBOL} balance covers the deposit`, detail: balance === undefined ? "Checked once a wallet is connected." : `Your wallet holds ${fmtAmount(balance)}; the deposit is ${fmtAmount(total)}.` },
    { ok: allowance === undefined ? undefined : allowance >= total && total > 0n ? true : undefined, label: "Token approval", detail: allowance === undefined ? "Checked once a wallet is connected." : allowance >= total && total > 0n ? "The contract is already approved for this amount." : `The next stage asks you to approve exactly ${fmtAmount(total)}, no more, for the Footfall contract.` },
    { ok: readiness.native === undefined || readiness.gasUpperBound === undefined ? undefined : readiness.native >= readiness.gasUpperBound, label: `${symbol} for gas`, detail: readiness.native === undefined ? (w.account ? "The RPC did not report your gas balance." : "Checked once a wallet is connected.") : `Your wallet holds ${fmtNative(readiness.native)} ${symbol}. The two transactions are limited to about ${readiness.gasUpperBound !== undefined ? fmtNative(readiness.gasUpperBound) : "?"} ${symbol} at the current gas price. You pay for gas used, which is usually much less.` },
  ];

  const timing = ev.conditions;
  return (
    <div className="flex flex-col gap-10">
      <Note>Nothing here is sent yet. This is the last look before you fund. Read each part; the acknowledgements at the end are required.</Note>

      <section aria-labelledby="r-terms" className="flex flex-col gap-3">
        <h3 id="r-terms" className="heading text-3xl">1. Funding conditions</h3>
        <dl className="plate grid gap-x-8 gap-y-2.5 rounded-xl p-5 text-sm md:grid-cols-[auto_1fr]" data-review-terms>
          <dt className="text-mid">Funder</dt><dd translate="no" className="break-all font-mono text-[0.8125rem]">{w.account ?? "Your connected wallet"}</dd>
          <dt className="text-mid">Builder (receives earned tiers)</dt><dd translate="no" className="break-all font-mono text-[0.8125rem]">{call?.policy.beneficiary ?? "…"}{ev.builder.status === "ok" && ev.builder.name ? ` (${ev.builder.name})` : ""}</dd>
          <dt className="text-mid">Cohort</dt><dd>{ev.cohort.ok} merchant wallets, fixed</dd>
          <dt className="text-mid">Activation</dt><dd>Two paid invoices of at least {timing.minAmount !== undefined ? fmtAmount(timing.minAmount) : "…"}, the second at least {timing.gapSeconds !== undefined ? fmtDuration(timing.gapSeconds) : "…"} after the first</dd>
          <dt className="text-mid">Tier 1</dt><dd className="tnum">{ev.milestones.t1} wallets activated: {ev.milestones.r1 !== undefined ? fmtAmount(ev.milestones.r1) : "…"}</dd>
          <dt className="text-mid">Tier 2</dt><dd className="tnum">{ev.milestones.t2} wallets activated: {ev.milestones.r2 !== undefined ? fmtAmount(ev.milestones.r2) : "…"} (in addition)</dd>
          <dt className="text-mid">Deposit</dt><dd className="tnum font-semibold">{fmtAmount(total)}, all of it now</dd>
          <dt className="text-mid">Contract</dt><dd translate="no" className="break-all font-mono text-[0.8125rem]">{FOOTFALL_ADDRESS ? <a className="link" href={`${EXPLORER}/address/${FOOTFALL_ADDRESS}`} target="_blank" rel="noreferrer">{FOOTFALL_ADDRESS}</a> : "Not configured"}</dd>
        </dl>
      </section>

      <section aria-labelledby="r-roster" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h3 id="r-roster" className="heading text-3xl">2. Merchant roster and identity evidence</h3>
          <Button type="button" variant="outline" size="sm" onClick={lookupAll} disabled={looking || !call}>{looking ? "Looking up…" : names ? "Look up again" : "Look up QIE IDs"}</Button>
        </div>
        <p className="max-w-[70ch] text-sm text-mid">
          A QIE ID next to a wallet is extra evidence of who holds it, nothing more: a wallet can have no name, and a name does not prove consent. The lookup asks QIE&apos;s public read-only service about each wallet address on this list, which sends it to that service; nothing else is sent.
        </p>
        <ol className="plate flex max-h-80 flex-col divide-y divide-rule overflow-y-auto rounded-xl" data-review-roster tabIndex={0} aria-label="Merchant wallets in the cohort">
          {(call?.roster ?? []).map((a, i) => {
            const n = names?.[a.toLowerCase()];
            const typed = ev.cohort.lines[i]?.status;
            const typedName = typed && typed.kind === "ok" ? typed.name : undefined;
            return (
              <li key={a} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5">
                <span className="tnum w-6 text-sm text-mid">{i + 1}</span>
                <span translate="no" className="break-all font-mono text-[0.8125rem]">{a}</span>
                <span className="text-sm text-mid">
                  {typedName ? <>entered as <b className="text-ink">{typedName}</b></> : n ? (n.name ? <b className="text-ink">{n.name}</b> : n.failed ? "could not be checked" : "no QIE ID") : null}
                </span>
              </li>
            );
          })}
        </ol>
        <ConsentPanel ev={ev} termsKey={termsKey} />
        {stamp && <p className="text-xs text-mid" data-lookup-stamp>QIE IDs looked up at {new Date(stamp.at).toLocaleTimeString()}, {stamp.ms} ms. A wallet shown without a name either has none or the service could not say; neither is a finding.</p>}
      </section>

      <section aria-labelledby="r-exposure" className="flex flex-col gap-3">
        <h3 id="r-exposure" className="heading text-3xl">3. What the terms expose</h3>
        {ev.milestones.terms && ev.milestones.exposure ? (
          <>
            <ExposurePanel terms={ev.milestones.terms} exposure={ev.milestones.exposure} rosterSize={ev.cohort.ok} />
            <details className="plate rounded-xl p-4">
              <summary className="cursor-pointer text-sm font-semibold">If some payments were reimbursed (a hypothetical)</summary>
              <SensitivityTable terms={ev.milestones.terms} className="mt-3" />
            </details>
          </>
        ) : null}
      </section>

      <section aria-labelledby="r-timing" className="flex flex-col gap-3">
        <h3 id="r-timing" className="heading text-3xl">4. Timing</h3>
        <dl className="plate grid gap-x-8 gap-y-2.5 rounded-xl p-5 text-sm md:grid-cols-[auto_1fr]" data-review-timing>
          <dt className="text-mid">Opens</dt><dd>{timing.startSec !== undefined ? `${local(timing.startSec)} · ${utc(timing.startSec)}` : "…"}</dd>
          <dt className="text-mid">Closes</dt><dd>{timing.endSec !== undefined ? `${local(timing.endSec)} · ${utc(timing.endSec)}` : "…"}</dd>
          <dt className="text-mid">Repeat interval</dt><dd>{timing.gapSeconds !== undefined ? fmtDuration(timing.gapSeconds) : "…"}</dd>
          <dt className="text-mid">Invoices</dt><dd>Can be created and paid only inside the window; the close is also their expiry.</dd>
          <dt className="text-mid">Refunds</dt><dd>A tier that is not earned can be refunded to the funder from the close. An earned tier stays claimable by the builder.</dd>
        </dl>
      </section>

      <section aria-labelledby="r-ready" className="flex flex-col gap-3">
        <h3 id="r-ready" className="heading text-3xl">5. Your wallet and the escrow</h3>
        <ul className="plate flex flex-col divide-y divide-rule rounded-xl px-5" data-readiness>{rows.map((r) => <Check key={r.label} row={r} />)}</ul>
        {balance !== undefined && balance < total && <GetQusdc className="plate rounded-xl p-4" />}
        <SolvencyCard />
        <p className="text-sm text-mid">Funding adds {fmtAmount(total)} to what the contract holds and the same amount to what it records as owed; the contract checks that the exact amount arrived or refuses the programme.</p>
      </section>

      <section aria-labelledby="r-security" className="flex flex-col gap-3">
        <h3 id="r-security" className="heading text-3xl">6. What you are relying on</h3>
        <ul className="plate flex list-disc flex-col gap-2 rounded-xl py-5 pr-5 pl-9 text-sm" data-review-assumptions>
          <li>The Footfall contract has no owner, admin, pause or upgrade path. Nobody, including its authors, can change a programme or move its deposit. A defect would need a new deployment.</li>
          <li>The deposit is held in {TOKEN_SYMBOL}. The token's administrator can give any address the power to burn tokens held by any other address, this contract included; today only a vault that burns its caller's own tokens holds it. Footfall cannot prevent a change; it can only show a shortfall.</li>
          <li>The contract can see payments, not people. Two payments from outside the cohort activate a wallet, even if the cohort&apos;s own people made them.</li>
          <li>A wallet can change hands. The merchant you meant may not control the address any more.</li>
          <li>Your wallet and the QIE RPC are trusted to show you what is signed and what happened. Check the transaction on the explorer afterwards.</li>
        </ul>
      </section>

      <section aria-labelledby="r-ack" className="flex flex-col gap-3">
        <h3 id="r-ack" className="heading text-3xl">7. Acknowledge before you fund</h3>
        <div className="flex flex-col gap-2" data-acks>
          {ev.requiredAcks.map((id) => (
            <label key={id} className={cn("plate flex cursor-pointer items-start gap-3 rounded-xl p-4 text-sm", draft.ack[id] && "ring-2 ring-ink")}>
              <Checkbox checked={draft.ack[id]} onCheckedChange={(c) => onAck(id, c === true)} className="mt-0.5" data-ack={id} />
              <span>{ACK_TEXT[id](ev)}</span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
