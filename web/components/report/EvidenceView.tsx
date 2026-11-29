"use client";
import Link from "next/link";
import { ArrowUpRight, Check, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Address } from "viem";
import { ExportBar } from "@/components/report/ExportBar";
import { PolicySentence } from "@/components/programme/PolicySentence";
import { SolvencyCard } from "@/components/programme/SolvencyCard";
import { Addr } from "@/components/ui/addr";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Note } from "@/components/ui/states";
import { EXPLORER, REPO_URL, TOKEN_SYMBOL, chain, txUrl } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtDuration, fmtSpan } from "@/lib/format";
import { buildReport, type Report, type ReportContext } from "@/lib/report";
import { useIdentityLookup } from "@/lib/useIdentities";
import { useWallet } from "@/lib/wallet";

const TIER_STATE: Record<string, string> = { unmet: "Not earned", earned: "Earned, not yet claimed", claimed: "Claimed by the builder", refunded: "Refunded to the funder" };
/** A moment in full, with its zone: a reviewer in another country must be able to read it the same way. */
// (dateStyle and timeStyle cannot be combined with timeZoneName: the browser throws, so the parts are spelled out.)
const stamp = (sec: number) => new Date(sec * 1000).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short" });
const big = (s: string) => BigInt(s);
const tokens = (s: string) => fmtAmount(big(s));

function Layer({ kind }: { kind: "state" | "derived" }) {
  return (
    <span data-layer={kind} className="silk inline-flex items-center gap-1.5 rounded-full border border-edge px-2.5 py-0.5 text-[0.6875rem]">
      <span aria-hidden className="led" data-kind={kind === "state" ? undefined : "off"} />
      {kind === "state" ? "Contract state, exact" : "Derived from events"}
    </span>
  );
}

function Section({ id, n, title, layers, children }: { id: string; n: number; title: string; layers?: ("state" | "derived")[]; children: ReactNode }) {
  return (
    <section aria-labelledby={`ev-${id}`} data-evidence-section={id} className="flex flex-col gap-4 print:gap-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h2 id={`ev-${id}`} className="heading text-3xl md:text-4xl print:text-2xl"><span className="tnum text-mid">{n}. </span>{title}</h2>
        {layers?.map((l) => <Layer key={l} kind={l} />)}
      </div>
      {children}
    </section>
  );
}

const TxLink = ({ hash, label = "Transaction" }: { hash?: string | null; label?: string }) =>
  hash ? <a className="link inline-flex items-center gap-1 text-xs break-all" href={txUrl(hash)} target="_blank" rel="noreferrer">{label} <ArrowUpRight className="size-3 shrink-0 print:hidden" aria-hidden /><span className="hidden font-mono print:inline">{hash}</span></a>
    : <span className="text-xs text-mid">No link: not in the loaded history</span>;

const Row = ({ k, children }: { k: string; children: ReactNode }) => (<><dt className="text-mid">{k}</dt><dd className="min-w-0">{children}</dd></>);

/**
 * The public evidence report of one programme: why a reward was, or was not, released, in a form that can be checked without trusting
 * this page. It reads the chain and nothing else, needs no wallet, separates what the contract states now (exact) from what is derived
 * from events (and says how complete that is), recomputes the policy hash and reports the real outcome, and exports what it shows.
 */
export function EvidenceView({ v }: { v: ProgramView }) {
  const { read } = useWallet();
  if (!read) return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  return <Evidence v={v} contract={read.address} />;
}

function Evidence({ v, contract }: { v: ProgramView; contract: Address }) {
  const { read } = useWallet();
  const [token, setToken] = useState<Address>();
  useEffect(() => {
    let live = true;
    void read?.token().then((t) => { if (live) setToken(t); }).catch(() => undefined);
    return () => { live = false; };
  }, [read]);

  const wallets = useMemo(() => v.roster.map((a) => a.toLowerCase()), [v.roster]);
  const ids = useIdentityLookup(wallets);

  const ctx: ReportContext = useMemo(() => ({
    chain: { id: chain.id, name: chain.name, explorer: EXPLORER },
    contract,
    token: { address: token, symbol: TOKEN_SYMBOL, decimals: 6 },
    identities: ids.state.phase === "done" ? { names: Object.fromEntries(Object.entries(ids.state.names).map(([a, x]) => [a, x.name])), at: ids.state.at ?? 0, ms: ids.state.ms ?? 0 } : undefined,
    now: v.fetchedAt,
  }), [contract, token, ids.state, v.fetchedAt]);

  const r: Report = useMemo(() => buildReport(v, ctx), [v, ctx]);
  const t = r.programme.terms;
  const m = r.state.money;
  const verification = r.programme.policy.verification;
  const named = (a: string) => (ids.state.phase === "done" ? ids.state.names[a.toLowerCase()]?.name ?? null : null);
  const qualifying = (w: string) => r.qualifyingPayments.filter((p) => p.merchant.toLowerCase() === w.toLowerCase());
  const additional = Math.max(0, r.derived.coverage.paymentsKnown - r.qualifyingPayments.length);
  const rows = v.roster.map((w, i) => {
    const mer = v.merchants.find((x) => x.address.toLowerCase() === w.toLowerCase());
    const tl = v.timelines.find((x) => x.address.toLowerCase() === w.toLowerCase());
    const status = mer?.activated ? "activated" : mer && mer.firstPaidAt > 0n ? "paid-once" : "no-payment";
    const pays = qualifying(w);
    return { w, i, status, first: pays.find((p) => p.role === "first"), activating: pays.find((p) => p.role === "activation"), act: r.activations.find((a) => a.merchant.toLowerCase() === w.toLowerCase()), tl, counted: mer?.paidCount ?? 0 };
  });
  const claimed = r.state.claimedTx, refunded = r.state.refundedTx;
  const settlements = [...claimed.map((s) => ({ ...s, label: "Claim" })), ...refunded.map((s) => ({ ...s, label: "Refund" }))];

  return (
    <article className="flex flex-col gap-14 print:gap-8" data-evidence data-programme-id={r.programme.id}>
      {/* What this is, when it was made and from which block */}
      <div className="plate flex flex-col gap-4 rounded-xl p-5 print:border print:p-3 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <dl className="grid gap-x-8 gap-y-1.5 text-sm md:grid-cols-[auto_1fr]">
            <Row k="Generated"><span data-generated-at>{stamp(r.generatedAtUnix)} <span className="text-mid">({r.generatedAt})</span></span></Row>
            <Row k="Chain snapshot"><span data-snapshot>Block {r.snapshot.blockNumber ?? "unknown"} · chain time {stamp(r.snapshot.chainTimeUnix)}</span></Row>
            <Row k="Source">{chain.name} (chain {chain.id}) read through this page&apos;s RPC; nothing else. No wallet was used.</Row>
          </dl>
          <ExportBar report={r} />
        </div>
        <p className="max-w-[78ch] text-sm text-mid">
          Read the sections tagged <b className="text-ink">Contract state, exact</b> as what the contract says at the snapshot block. Sections tagged <b className="text-ink">Derived from events</b> are computed from the contract&apos;s event history, whose completeness is stated in section 9.
          {" "}Every amount is exact; the JSON export carries each one as a decimal string of base units.
        </p>
      </div>

      <Section id="summary" n={1} title="Summary" layers={["state", "derived"]}>
        <div className="flex max-w-[78ch] flex-col gap-3 text-lg leading-relaxed" data-evidence-summary>
          <p>
            Programme #{r.programme.id} on {chain.name} was created by <Addr a={r.programme.funder} /> to pay <Addr a={r.programme.beneficiary} /> if enrolled merchant wallets are paid twice, at least {fmtDuration(t.minGapSeconds)} apart, each payment at or above {tokens(t.minAmount)}.
            It commits {tokens(m.deposited)} in two tiers: {t.tier1.threshold} activated wallets release {tokens(t.tier1.amount)}, and {t.tier2.threshold} release a further {tokens(t.tier2.amount)}.
          </p>
          <p>
            At block {r.snapshot.blockNumber ?? "unknown"}, <b>{r.state.activatedWallets} of {t.rosterSize}</b> enrolled wallets have activated. Tier 1 is {TIER_STATE[r.state.tiers[0].state].toLowerCase()}; tier 2 is {TIER_STATE[r.state.tiers[1].state].toLowerCase()}.
            {" "}{tokens(m.claimed)} has been claimed by the builder and {tokens(m.refunded)} refunded to the funder; {tokens(m.remaining)} remains in escrow.
          </p>
          <p className="text-base text-mid">
            {r.derived.coverage.historyComplete
              ? `The payment history is complete: ${r.derived.coverage.paymentsKnown} of ${r.derived.coverage.paymentsTotal} paid invoices were read from ${r.derived.coverage.eventSource}.`
              : `The payment history is incomplete (${r.derived.coverage.paymentsKnown} of ${r.derived.coverage.paymentsTotal} paid invoices read from ${r.derived.coverage.eventSource}); figures that depend on it are lower bounds and are marked so.`}
          </p>
          {r.programme.rehearsal && <Note tone="warn"><b>This programme&apos;s repeat interval is under a day, so it is a rehearsal and not a pilot.</b> It tests the mechanism and is not evidence of adoption.</Note>}
        </div>
      </Section>

      <Section id="programme" n={2} title="The programme" layers={["state"]}>
        <dl className="plate grid gap-x-8 gap-y-3 rounded-xl p-5 text-sm md:grid-cols-[14rem_1fr] print:border print:shadow-none">
          <Row k="Programme"><span className="tnum">#{r.programme.id}</span></Row>
          <Row k="Chain">{chain.name} (chain id {chain.id})</Row>
          <Row k="Footfall contract"><Addr a={contract} full /> <a className="link ml-2 text-xs print:hidden" href={`${EXPLORER}/address/${contract}?tab=contract`} target="_blank" rel="noreferrer">verified source</a></Row>
          <Row k="Settlement token">{token ? <Addr a={token} full /> : "Reading…"} <span className="text-mid">({TOKEN_SYMBOL}, {r.token.decimals} decimals)</span></Row>
          <Row k="Funder"><Addr a={r.programme.funder} full /></Row>
          <Row k="Builder (beneficiary)"><Addr a={r.programme.beneficiary} full /></Row>
          <Row k="Window"><time dateTime={t.startIso}>{stamp(t.startUnix)}</time> to <time dateTime={t.endIso}>{stamp(t.endUnix)}</time></Row>
          <Row k="Repeat interval">{fmtDuration(t.minGapSeconds)} <span className="text-mid">({t.minGapSeconds.toLocaleString("en-US")} seconds)</span></Row>
          <Row k="Minimum payment">{tokens(t.minAmount)} <span className="text-mid">({t.minAmount} base units)</span></Row>
          <Row k="Cohort">{t.rosterSize} enrolled wallets, fixed when the programme was funded. The order matters: the policy hash covers it.</Row>
          <Row k="Created in">{r.state.creationTx ? <TxLink hash={r.state.creationTx.hash} /> : <span className="text-mid">The creation event is not in the loaded history.</span>}</Row>
        </dl>
        <table className="w-full text-left text-sm" data-reward-thresholds>
          <caption className="sr-only">Reward thresholds</caption>
          <thead><tr className="border-b border-ink/70 text-mid"><th scope="col" className="pr-4 pb-2 font-medium">Tier</th><th scope="col" className="pr-4 pb-2 font-medium">Activated wallets needed</th><th scope="col" className="pb-2 font-medium">Reward to the builder</th></tr></thead>
          <tbody>
            {[t.tier1, t.tier2].map((x, i) => (
              <tr key={i} className="border-b border-rule"><th scope="row" className="py-2.5 pr-4 text-left font-normal">Tier {i + 1}</th><td className="tnum py-2.5 pr-4">{x.threshold} of {t.rosterSize}</td><td className="tnum py-2.5">{tokens(x.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id="policy" n={3} title="Policy and verification" layers={["state"]}>
        <PolicySentence p={{ builder: r.programme.beneficiary, roster: t.rosterSize, threshold1: t.tier1.threshold, reward1: big(t.tier1.amount), threshold2: t.tier2.threshold, reward2: big(t.tier2.amount), minAmount: big(t.minAmount), gapSeconds: t.minGapSeconds }} />
        <div className="plate flex flex-col gap-4 rounded-xl p-5 print:border print:shadow-none">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 font-mono text-[0.8125rem] break-all" data-policy-hash>{r.programme.policy.hash}</p>
            <CopyButton value={r.programme.policy.hash} label="Copy hash" />
          </div>
          <p className="flex items-start gap-2 text-sm" data-verification={verification.outcome}>
            {verification.outcome === "match" && <><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-go-ink" strokeWidth={3} /><span><b>Policy hash: match.</b> Recomputed in this browser from the chain id ({chain.id}), the contract address, the programme number ({r.programme.id}), the terms and the {t.rosterSize} roster wallets in their stored order, it equals the hash the contract stores. The hash identifies exactly these terms on this chain and contract.</span></>}
            {verification.outcome === "mismatch" && <><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-alarm" /><span className="text-alarm"><b>Policy hash: mismatch.</b> The hash recomputed from the stored terms is <span className="font-mono text-xs break-all">{verification.recomputed}</span>, not the stored one. Do not rely on this programme until the difference is explained.</span></>}
            {verification.outcome === "not-performed" && <><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-mid" /><span><b>Policy hash: not verified.</b> The hash could not be recomputed here, so no verification is claimed.</span></>}
          </p>
          <details className="text-sm print:hidden">
            <summary className="cursor-pointer font-semibold">How to recompute it yourself</summary>
            <p className="mt-2 max-w-[72ch] text-mid">
              <span className="font-mono text-xs">keccak256(abi.encode(chainId, footfallContract, programId, terms, roster))</span>: the chain id, the contract address, the programme number, the ten fields of the terms in the order the contract declares them, and the roster as an array, in the order it was supplied. The encoding is written out in{" "}
              <a className="link" href={`${REPO_URL}/blob/main/docs/POLICY_ENCODING.md`} target="_blank" rel="noreferrer">docs/POLICY_ENCODING.md</a>.
              The JSON export contains every input, and <Link className="link" href="/app/reports">the file checker</Link> recomputes the hash from a file with no network.
            </p>
          </details>
        </div>
      </Section>

      <Section id="funding" n={4} title="Funding" layers={["state"]}>
        <dl className="plate divide-y divide-rule rounded-xl text-sm print:border print:shadow-none" data-funding>
          {([
            ["deposited", "Committed", m.deposited, "The grant, fully deposited when the programme was created."],
            ["earned", "Earned, not yet claimed", m.earnedUnclaimed, "Tiers whose threshold was reached and that nobody has claimed yet. Claimable by anyone; payable only to the builder."],
            ["claimed", "Claimed", m.claimed, "Paid to the builder."],
            ["locked", "Locked", m.locked, "Tiers not earned. Locked until the end, then refundable to the funder."],
            ["refunded", "Refunded", m.refunded, "Returned to the funder after the end."],
            ["remaining", "Remaining in escrow", m.remaining, "Earned and locked together: what this programme still holds."],
          ] as const).map(([key, label, value, note]) => (
            <div key={key} className="grid gap-x-6 gap-y-0.5 px-5 py-3 md:grid-cols-[14rem_14rem_1fr]" data-money={key} data-exact={value}>
              <dt className="font-medium">{label}</dt>
              <dd className="tnum"><b>{tokens(value)}</b><span className="ml-2 text-xs text-mid">{value} base units</span></dd>
              <dd className="text-mid">{note}</dd>
            </div>
          ))}
        </dl>
        <div className="print:hidden"><SolvencyCard /></div>
        <p className="max-w-[72ch] text-sm text-mid">The escrow check above covers the whole contract, not only this programme: every programme shares one token balance, so it is the place to look for a shortfall in the settlement token.</p>
      </Section>

      <Section id="milestones" n={5} title="Milestones" layers={["state", "derived"]}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Reward tiers and what became of them</caption>
            <thead><tr className="border-b border-ink/70 text-mid">{["Tier", "Needs", "Reward", "State", "Earned at", "Settlement"].map((h) => <th key={h} scope="col" className="pr-4 pb-2 font-medium last:pr-0">{h}</th>)}</tr></thead>
            <tbody>
              {[t.tier1, t.tier2].map((x, i) => {
                const earnedAt = v.tierEarnedAt[i as 0 | 1];
                const settle = settlements.filter((s) => s.tier === i + 1);
                return (
                  <tr key={i} className="border-b border-rule align-top">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">Tier {i + 1}</th>
                    <td className="tnum py-3 pr-4">{x.threshold} wallets</td>
                    <td className="tnum py-3 pr-4">{tokens(x.amount)}</td>
                    <td className="py-3 pr-4" data-tier-state={r.state.tiers[i].state}>{TIER_STATE[r.state.tiers[i].state]}</td>
                    <td className="py-3 pr-4">{earnedAt ? stamp(earnedAt) : <span className="text-mid">Not earned</span>}</td>
                    <td className="py-3">{settle.length ? settle.map((s) => <span key={s.hash} className="block"><TxLink hash={s.hash} label={s.label} /></span>) : <span className="text-mid">None yet</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="activations" n={6} title="Merchant activation records" layers={["state", "derived"]}>
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <Button variant="outline" size="sm" onClick={ids.run} disabled={ids.state.phase === "running"} data-testid="evidence-identity-lookup">
            {ids.state.phase === "running" ? "Looking up…" : ids.state.phase === "done" ? "Look up QIE IDs again" : `Look up QIE IDs for the ${wallets.length} cohort wallets`}
          </Button>
          <p className="text-xs text-mid">Optional. Sends each cohort address to QIE&apos;s public read-only lookup, three at a time. Nothing is looked up until you press this.</p>
        </div>
        {ids.state.phase === "done" && <p className="text-sm" data-identity-result>QIE IDs looked up {stamp(Math.floor((ids.state.at ?? 0) / 1000))} in {ids.state.ms} ms: {wallets.filter((a) => ids.state.names[a]?.name).length} of {wallets.length} cohort wallets have one. A name is evidence about a wallet, not about a person.</p>}
        <p className="max-w-[78ch] text-sm text-mid">One record for each wallet in the cohort, in the order it was enrolled. Invoice numbers, payers, amounts and times come from contract state; transaction links come from event history. Together they show the exact condition that was, or was not, satisfied.</p>
        <ol className="flex flex-col gap-4" aria-label="Activation records, one per enrolled wallet">
          {rows.map(({ w, i, status, first, activating, act, tl, counted }) => (
            <li key={w} className="plate break-inside-avoid rounded-xl p-5 print:border print:p-3 print:shadow-none" data-activation-row data-wallet={w.toLowerCase()} data-status={status}>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="tnum text-mid">{i + 1}</span>
                <Addr a={w} full />
                {named(w) && <b translate="no" data-qie-id>{named(w)}</b>}
                <span className="silk ml-auto rounded-full border border-edge px-2.5 py-0.5 text-[0.6875rem]">{status === "activated" ? "Activated" : status === "paid-once" ? "Paid once, not activated" : "No payment yet"}</span>
              </div>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm md:grid-cols-[14rem_1fr]">
                <Row k="Payments counted">{counted}</Row>
                <Row k="First qualifying payment">
                  {first ? <span>Invoice #{first.invoiceId}, {tokens(first.amount)}, paid by <Addr a={first.payer} /> at {first.paidAtUnix ? stamp(first.paidAtUnix) : "an unknown time"} <TxLink hash={first.tx?.hash} /></span> : <span className="text-mid">None yet.</span>}
                </Row>
                <Row k="Activating payment">
                  {activating ? <span>Invoice #{activating.invoiceId}, {tokens(activating.amount)}, paid by <Addr a={activating.payer} /> at {activating.paidAtUnix ? stamp(activating.paidAtUnix) : "an unknown time"} <TxLink hash={activating.tx?.hash} /></span>
                    : status === "paid-once" ? <span className="text-mid">Not yet. A second invoice of at least {tokens(t.minAmount)}, paid {tl?.repeatEligibleAt ? <>at or after {stamp(tl.repeatEligibleAt)}</> : <>at least {fmtDuration(t.minGapSeconds)} after the first</>}, would activate this wallet. A payment before then is recorded but does not count.</span>
                    : <span className="text-mid">Not yet.</span>}
                </Row>
                <Row k="Required interval">{fmtDuration(t.minGapSeconds)} <span className="text-mid">({t.minGapSeconds.toLocaleString("en-US")} s)</span></Row>
                <Row k="Actual interval">{act ? <span>{fmtSpan(act.actualIntervalSeconds)} <span className="text-mid">({act.actualIntervalSeconds.toLocaleString("en-US")} s; {act.actualIntervalSeconds - act.requiredIntervalSeconds >= 0 ? `${(act.actualIntervalSeconds - act.requiredIntervalSeconds).toLocaleString("en-US")} s beyond the requirement` : "short of the requirement"})</span></span> : <span className="text-mid">Not applicable until a second qualifying payment.</span>}</Row>
                <Row k="Condition">
                  {act
                    ? <span data-condition="satisfied"><Check aria-hidden className="mr-1 inline size-4 text-go-ink" strokeWidth={3} />Satisfied. Two paid invoices, both at or above {tokens(t.minAmount)}, the second {fmtSpan(act.actualIntervalSeconds)} after the first, which is at least {fmtDuration(t.minGapSeconds)}. {act.samePayer ? "Both were paid by the same wallet." : "They were paid by different wallets."}</span>
                    : <span data-condition="not-satisfied">Not satisfied at this snapshot.</span>}
                </Row>
              </dl>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="payments" n={7} title="Supporting payments" layers={["state", "derived"]}>
        <p className="max-w-[78ch] text-sm text-mid">The qualifying payments: each wallet&apos;s first payment and, where it activated, the payment that activated it. {additional > 0 ? `${additional} further paid invoice${additional === 1 ? " was" : "s were"} read; they count as payments but are not part of the activation condition and are not listed here.` : "No further paid invoices were read."}</p>
        {r.qualifyingPayments.length === 0 ? <p className="text-sm text-mid">No payment has been recorded for this programme yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-left text-sm" data-payments>
              <caption className="sr-only">Qualifying payments</caption>
              <thead><tr className="border-b border-ink/70 text-mid">{["Invoice", "Role", "Merchant", "Payer", "Amount", "Paid at", "Transaction"].map((h) => <th key={h} scope="col" className="pr-4 pb-2 font-medium last:pr-0">{h}</th>)}</tr></thead>
              <tbody>
                {r.qualifyingPayments.map((p) => (
                  <tr key={p.invoiceId} className="border-b border-rule align-top" data-payment-row data-role={p.role}>
                    <td className="tnum py-2.5 pr-4">#{p.invoiceId}</td>
                    <td className="py-2.5 pr-4">{p.role === "first" ? "First" : "Activating"}</td>
                    <td className="py-2.5 pr-4"><Addr a={p.merchant} /></td>
                    <td className="py-2.5 pr-4"><Addr a={p.payer} /></td>
                    <td className="tnum py-2.5 pr-4">{tokens(p.amount)}</td>
                    <td className="py-2.5 pr-4">{p.paidAtUnix ? stamp(p.paidAtUnix) : "—"}</td>
                    <td className="py-2.5"><TxLink hash={p.tx?.hash} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section id="integrity" n={8} title="Integrity observations" layers={["derived"]}>
        <p className="max-w-[78ch] text-sm text-mid">{r.integrity.note} They describe how the qualifying payments are distributed; they are not findings about anyone, and a benign explanation exists for each.</p>
        <dl className="plate grid gap-x-8 gap-y-2.5 rounded-xl p-5 text-sm md:grid-cols-[18rem_1fr] print:border print:shadow-none" data-integrity-summary>
          <Row k="Distinct payer wallets">{r.integrity.distinctPayers}{!r.derived.coverage.historyComplete && <span className="text-mid"> (lower bound: history incomplete)</span>}</Row>
          <Row k="Activations paid by one wallet twice">{r.integrity.repeat.samePayerBothPayments} of {r.integrity.repeat.activated}</Row>
          <Row k="Payers who paid several merchants">{r.integrity.concentration.sharedPayers.length}</Row>
          <Row k="Largest payer's share of payments">{r.integrity.concentration.largestPayer?.paymentShare ?? "none yet"}</Row>
          <Row k="Qualifying payments at exactly the minimum">{r.integrity.minimum.equalToMinimum} of {r.integrity.minimum.ofQualifying}</Row>
          <Row k="Repeat payments right after the interval">{r.integrity.timing.immediateRepeats}</Row>
          <Row k="Activations in one cluster">{r.integrity.timing.activationClusters} cluster{r.integrity.timing.activationClusters === 1 ? "" : "s"}</Row>
          <Row k="Cheapest cost to force tier 1">{r.integrity.exposure.valid ? <>{tokens(r.integrity.exposure.tier1GrossVolume)} paid to merchants, against a reward of {tokens(t.tier1.amount)}</> : "not computed"}</Row>
        </dl>
        <p className="text-sm print:hidden"><Link className="link" href={`/program/${r.programme.id}/integrity`}>Open the full integrity analysis</Link>, with the numbers behind each observation.</p>
      </Section>

      <Section id="coverage" n={9} title="Data coverage" layers={["state", "derived"]}>
        <dl className="plate grid gap-x-8 gap-y-2.5 rounded-xl p-5 text-sm md:grid-cols-[18rem_1fr] print:border print:shadow-none" data-coverage>
          <Row k="Contract state">Read at block {r.snapshot.blockNumber ?? "unknown"}, chain time {stamp(r.snapshot.chainTimeUnix)}. Complete: it does not depend on any index.</Row>
          <Row k="Event history">Read from {r.derived.coverage.eventSource}. {r.derived.coverage.historyComplete ? "Complete." : <b>Incomplete.</b>} {r.derived.coverage.note ?? ""}</Row>
          <Row k="Paid invoices read">{r.derived.coverage.paymentsKnown} of {r.derived.coverage.paymentsTotal}</Row>
          <Row k="QIE IDs">{r.identity ? `Looked up ${stamp(r.identity.lookedUpAtUnix)}: ${r.identity.note}` : "Not looked up; none appear in this report."}</Row>
          <Row k="Report generated">{r.generatedAt}</Row>
        </dl>
        <p className="max-w-[78ch] text-sm text-mid">An empty list from an index that could not be asked is never reported as &ldquo;no payments&rdquo;: when history is unavailable, this report says so and shows contract state only.</p>
      </Section>

      <Section id="limitations" n={10} title="What this report does not show" layers={["derived"]}>
        <ul className="flex max-w-[78ch] list-disc flex-col gap-1.5 pl-5 text-sm">
          {r.limitations.map((l) => <li key={l}>{l}</li>)}
          <li>It does not show that a wallet is a unique person or business, that a payment was a real sale, or that the payer was independent of the builder.</li>
          <li>Footfall is not independently audited, and the settlement token&apos;s administrator can give any address the power to burn tokens held by any other address, escrow included; the contract cannot constrain that (see <Link className="link" href="/security">Security</Link>).</li>
        </ul>
      </Section>

      <Section id="references" n={11} title="Blockchain references" layers={["derived"]}>
        <ul className="flex flex-col gap-1.5 text-sm" data-references>
          <li>Footfall contract: <Addr a={contract} full /></li>
          {token && <li>Settlement token: <Addr a={token} full /></li>}
          {r.state.creationTx && <li>Programme created: <TxLink hash={r.state.creationTx.hash} /></li>}
          {claimed.map((c) => <li key={c.hash}>Tier {c.tier} claimed, {tokens(c.amount)}: <TxLink hash={c.hash} /></li>)}
          {refunded.map((c) => <li key={c.hash}>Tier {c.tier} refunded, {tokens(c.amount)}: <TxLink hash={c.hash} /></li>)}
          <li className="print:hidden"><Link className="link" href={`/program/${r.programme.id}`}>The programme dashboard</Link></li>
        </ul>
      </Section>
    </article>
  );
}
