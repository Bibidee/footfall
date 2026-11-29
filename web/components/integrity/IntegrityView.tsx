"use client";
import { ArrowUpRight } from "lucide-react";
import { useMemo, useState } from "react";
import { ExposurePanel, SensitivityTable } from "@/components/programme/ExposurePanel";
import { Addr } from "@/components/ui/addr";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/ui/states";
import { EXPLORER, EXPLORER_API, txUrl } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtSpan, fmtStamp } from "@/lib/format";
import { FUNDING_LIMITS, loadFundingRelations, noLookup, type FundingResult } from "@/lib/funding";
import { analyseIntegrity, type ActivationRecord, type IntegrityReport, type PayerRow } from "@/lib/integrity";
import { lookupFailed, lookupQieId } from "@/lib/qieid";
import { useWallet } from "@/lib/wallet";
import { cn } from "@/lib/utils";
import type { Terms } from "@/lib/economics";

const pct = (r: { text: string } | undefined) => (r ? `${r.text}%` : "n/a");
const TxLink = ({ hash, label = "Transaction" }: { hash?: string; label?: string }) =>
  hash ? <a className="link inline-flex items-center gap-1 text-xs" href={txUrl(hash)} target="_blank" rel="noreferrer">{label} <ArrowUpRight className="size-3" aria-hidden /></a> : <span className="text-xs text-mid">No link</span>;

function Section({ id, title, blurb, children }: { id: string; title: string; blurb?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4" data-integrity-section={id}>
      <div><h2 id={id} className="heading text-3xl md:text-4xl">{title}</h2>{blurb && <p className="mt-2 max-w-[72ch] text-sm text-mid">{blurb}</p>}</div>
      {children}
    </section>
  );
}

function Bar({ share, className }: { share: { numerator: bigint; denominator: bigint } | undefined; className?: string }) {
  const w = share && share.denominator > 0n ? Number((share.numerator * 10_000n) / share.denominator) / 100 : 0;
  return <span aria-hidden className={cn("block h-2 rounded-full bg-ink", className)} style={{ width: `${Math.max(w > 0 ? 2 : 0, Math.min(100, w))}%` }} />;
}

function Evidence({ r }: { r: IntegrityReport }) {
  const e = r.evidence;
  return (
    <Section id="g-evidence" title="Evidence coverage" blurb="Which data this analysis read, and how much of the programme it covers.">
      <dl className="plate grid gap-x-8 gap-y-2.5 rounded-xl p-5 text-sm md:grid-cols-[auto_1fr]" data-evidence>
        <dt className="text-mid">Programme</dt><dd>#{r.programmeId}</dd>
        <dt className="text-mid">Snapshot</dt>
        <dd>{r.snapshot.blockNumber !== undefined ? <>block <a className="link font-mono" href={`${EXPLORER}/block/${r.snapshot.blockNumber}`} target="_blank" rel="noreferrer">{r.snapshot.blockNumber.toString()}</a>, </> : null}chain time {fmtStamp(r.snapshot.timestamp)}</dd>
        <dt className="text-mid">Event source</dt><dd>{e.source === "explorer" ? "The explorer's log index" : e.source === "rpc" ? "Bounded RPC log queries" : "None: contract state only"}</dd>
        <dt className="text-mid">Payments seen</dt>
        <dd data-coverage={e.historyComplete ? "complete" : "partial"}>{e.paymentsKnown} of {e.paymentsTotal} paid invoices, with amount and payer. {e.historyComplete ? <b>Complete.</b> : <b className="text-alarm">Not complete: observations that need every payment are lower bounds.</b>}</dd>
        <dt className="text-mid">Qualifying payments</dt><dd>{r.qualifying.length}, all taken from contract state (a wallet&apos;s first payment and its activating payment). These are exact whatever the history says.</dd>
        {e.note && <><dt className="text-mid">Note</dt><dd>{e.note}</dd></>}
      </dl>
      <details className="plate rounded-xl p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Thresholds used (so every observation can be re-derived)</summary>
        <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-mid">
          <li>A repeat is “immediate” if it lands within <b className="text-ink">{r.thresholds.immediateSeconds} s</b> of becoming eligible ({r.thresholds.immediateBps / 100}% of the interval, no less than {r.thresholds.immediateMinSeconds} s and no more than {r.thresholds.immediateMaxSeconds} s).</li>
          <li>Activations are one cluster when each is within <b className="text-ink">{r.thresholds.clusterWindowSeconds} s</b> of the one before; reported from {r.thresholds.clusterMin} activations.</li>
          <li>“Near the end” is the last <b className="text-ink">{r.thresholds.nearEndBps / 100}%</b> of the window, from {fmtStamp(r.thresholds.nearEndFrom)}.</li>
          <li>A payer is “shared” when it paid at least <b className="text-ink">{r.thresholds.sharedPayerMin}</b> different merchants with qualifying payments.</li>
          <li>Amount bands are multiples of the minimum invoice: exactly the minimum, up to {String(r.thresholds.bandMultiples[0])}×, up to {String(r.thresholds.bandMultiples[1])}×, above.</li>
        </ul>
      </details>
    </Section>
  );
}

function Payers({ r, names }: { r: IntegrityReport; names: Record<string, string | null> }) {
  const c = r.concentration;
  return (
    <Section id="g-payers" title="Payer distribution" blurb="Who paid the qualifying payments. A payer who paid several merchants may be a loyal customer; this shows the pattern and leaves the judgement to you.">
      <div className="grid gap-3 sm:grid-cols-3" data-payer-summary>
        <div className="plate rounded-xl p-4"><p className="silk">Distinct payers</p><p className="tnum heading mt-1 text-4xl">{r.distinctPayers}</p><p className="mt-1 text-xs text-mid">across {r.qualifying.length} qualifying payments</p></div>
        <div className="plate rounded-xl p-4"><p className="silk">Largest payer</p><p className="tnum heading mt-1 text-4xl">{c.largest ? pct(c.largest.paymentShare) : "n/a"}</p><p className="mt-1 text-xs text-mid">of qualifying payments{c.largest ? `, ${pct(c.largest.volumeShare)} of their volume` : ""}</p></div>
        <div className="plate rounded-xl p-4"><p className="silk">Concentration index</p><p className="tnum heading mt-1 text-4xl">{c.hhiByPayments?.text ?? "n/a"}</p><p className="mt-1 text-xs text-mid">Herfindahl–Hirschman, 0 to 10,000, by payments{c.hhiByVolume ? `; ${c.hhiByVolume.text} by volume` : ""}</p></div>
      </div>
      <p className="max-w-[72ch] text-xs text-mid">The index is the sum, over payers, of the square of each payer&apos;s share of the payments (as a percentage). 10,000 means one payer made every payment; with N equal payers it is 10,000 ÷ N. It is computed exactly from whole numbers and rounded only here.</p>
      {r.payers.length === 0 ? <p className="plate rounded-xl p-5 text-mid">No qualifying payments yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm" data-payers>
            <caption className="sr-only">Payers of qualifying payments</caption>
            <thead><tr className="silk border-b border-rule"><th scope="col" className="py-2.5 pr-4 font-semibold">Payer</th><th scope="col" className="py-2.5 pr-4 font-semibold">Payments</th><th scope="col" className="py-2.5 pr-4 font-semibold">Share of payments</th><th scope="col" className="py-2.5 pr-4 font-semibold">Volume</th><th scope="col" className="py-2.5 pr-4 font-semibold">Share of volume</th><th scope="col" className="py-2.5 font-semibold">Merchants paid</th></tr></thead>
            <tbody>
              {r.payers.map((p) => <PayerLine key={p.payer} p={p} name={names[p.payer.toLowerCase()]} />)}
            </tbody>
          </table>
        </div>
      )}
      {c.sharedPayers.length > 0 && (
        <div className="plate flex flex-col gap-3 rounded-xl p-5" data-shared-payers>
          <h3 className="heading text-2xl">Payers who paid more than one merchant</h3>
          <p className="text-sm text-mid">Each of these paid at least {r.thresholds.sharedPayerMin} different merchants. A customer can legitimately buy from several shops; the merchants listed below share this payer, which is all that is observed.</p>
          <ul className="flex flex-col gap-2 text-sm">
            {c.sharedPayers.map((p) => (
              <li key={p.payer} className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><Addr a={p.payer} /> <span className="text-mid">paid {p.merchants.length} merchants:</span> {p.merchants.map((m) => <Addr key={m} a={m} />)}</li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function PayerLine({ p, name }: { p: PayerRow; name?: string | null }) {
  return (
    <tr className="border-b border-rule align-top" data-payer-row>
      <td className="whitespace-nowrap py-3 pr-4"><span className="flex flex-col gap-0.5">{name && <b translate="no" className="text-sm">{name}</b>}<Addr a={p.payer} /></span></td>
      <td className="tnum py-3 pr-4">{p.payments}<span className="mt-1 flex flex-wrap gap-x-2">{p.txs.slice(0, 3).map((t, i) => <TxLink key={t} hash={t} label={`#${i + 1}`} />)}{p.txs.length > 3 && <span className="text-xs text-mid">+{p.txs.length - 3}</span>}</span></td>
      <td className="tnum py-3 pr-4"><span className="block w-28">{pct(p.paymentShare)}<Bar share={p.paymentShare && { numerator: p.paymentShare.numerator, denominator: p.paymentShare.denominator * 100n }} className="mt-1" /></span></td>
      <td className="tnum py-3 pr-4">{fmtAmount(p.volume)}</td>
      <td className="tnum py-3 pr-4">{pct(p.volumeShare)}</td>
      <td className="tnum py-3">{p.merchants.length}</td>
    </tr>
  );
}

function ActivationRow({ a }: { a: ActivationRecord }) {
  return (
    <tr className="border-b border-rule align-top" data-activation-row>
      <td className="whitespace-nowrap py-3 pr-4"><Addr a={a.merchant} /></td>
      <td className="py-3 pr-4"><span className="tnum block">{fmtStamp(a.firstAt)}</span><span className="block text-xs text-mid">paid by <Addr a={a.firstPayer} /></span><TxLink hash={a.firstTx} /></td>
      <td className="py-3 pr-4"><span className="tnum block">{fmtStamp(a.activatedAt)}</span><span className="block text-xs text-mid">paid by <Addr a={a.activatingPayer} /></span><TxLink hash={a.activationTx} /></td>
      <td className="tnum py-3 pr-4">{fmtSpan(a.elapsedSeconds)}<span className="block text-xs text-mid">required {fmtSpan(a.requiredSeconds)}; {a.slackSeconds === 0 ? "exactly on time" : `${fmtSpan(a.slackSeconds)} later`}</span></td>
      <td className="py-3">{a.samePayer ? "Same payer address both times" : "Different payer addresses"}</td>
    </tr>
  );
}

function Activations({ r }: { r: IntegrityReport }) {
  return (
    <Section id="g-activations" title="Merchant activation evidence" blurb="For every activated wallet, the two payments that activated it, with their transactions.">
      <div className="grid gap-3 sm:grid-cols-3" data-repeat-summary>
        <div className="plate rounded-xl p-4"><p className="silk">Activated wallets</p><p className="tnum heading mt-1 text-4xl">{r.repeat.activated}</p></div>
        <div className="plate rounded-xl p-4"><p className="silk">Same payer both times</p><p className="tnum heading mt-1 text-4xl">{r.repeat.samePayerBothPayments}</p></div>
        <div className="plate rounded-xl p-4"><p className="silk">Different payers</p><p className="tnum heading mt-1 text-4xl">{r.repeat.differentPayers}</p></div>
      </div>
      <p className="max-w-[72ch] text-sm text-mid">{r.repeat.note}</p>
      {r.activations.length === 0 ? <p className="plate rounded-xl p-5 text-mid">No wallet has activated yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm" data-activations>
            <caption className="sr-only">Activation evidence per merchant</caption>
            <thead><tr className="silk border-b border-rule"><th scope="col" className="py-2.5 pr-4 font-semibold">Merchant</th><th scope="col" className="py-2.5 pr-4 font-semibold">First payment</th><th scope="col" className="py-2.5 pr-4 font-semibold">Activating payment</th><th scope="col" className="py-2.5 pr-4 font-semibold">Interval</th><th scope="col" className="py-2.5 font-semibold">Payers</th></tr></thead>
            <tbody>{r.activations.map((a) => <ActivationRow key={a.merchant} a={a} />)}</tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Amounts({ r }: { r: IntegrityReport }) {
  const m = r.minimum;
  const max = Math.max(1, ...m.bands.map((b) => b.count));
  return (
    <Section id="g-amounts" title="Payment amounts" blurb="How the qualifying payments sit against the minimum. Payments at exactly the minimum can be a sensible response to the programme's own incentive, or coordinated; the numbers alone cannot say which.">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="plate rounded-xl p-4" data-min-share><p className="silk">At exactly the minimum</p><p className="tnum heading mt-1 text-4xl">{m.equalToMinimum.count} of {m.equalToMinimum.of}</p><p className="mt-1 text-xs text-mid">{pct(m.equalToMinimum.share)} of qualifying payments equal {fmtAmount(m.minAmount)}</p></div>
        <div className="plate rounded-xl p-4"><p className="silk">Median</p><p className="tnum heading mt-1 text-4xl">{m.median !== undefined ? fmtAmount(m.median) : "n/a"}</p><p className="mt-1 text-xs text-mid">middle qualifying payment</p></div>
        <div className="plate rounded-xl p-4"><p className="silk">Range</p><p className="tnum heading mt-1 text-4xl">{m.smallest !== undefined && m.largest !== undefined ? `${fmtAmount(m.smallest)} to ${fmtAmount(m.largest)}` : "n/a"}</p></div>
      </div>
      <ul className="plate flex flex-col gap-2 rounded-xl p-5 text-sm" data-bands>
        {m.bands.map((b) => (
          <li key={b.label} className="grid grid-cols-[minmax(9rem,14rem)_1fr_2rem] items-center gap-3"><span className="text-mid">{b.label}</span><span className="h-2.5 rounded-full bg-sunk shadow-well"><span className="block h-2.5 rounded-full bg-ink" style={{ width: `${(b.count / max) * 100}%` }} /></span><span className="tnum text-right">{b.count}</span></li>
        ))}
      </ul>
    </Section>
  );
}

function Timing({ r }: { r: IntegrityReport }) {
  const t = r.timing;
  return (
    <Section id="g-timing" title="Timing observations" blurb="Descriptive patterns in when payments arrived, with the thresholds written out above. None of them says anything about intent.">
      <ul className="grid gap-3 md:grid-cols-2" data-timing>
        <li className="plate rounded-xl p-4"><p className="silk">Repeat right after eligibility</p><p className="tnum heading mt-1 text-4xl">{t.immediateRepeats.count} of {t.immediateRepeats.of}</p><p className="mt-1 text-xs text-mid">activations landed within {r.thresholds.immediateSeconds} s of becoming eligible.{t.immediateRepeats.items.length > 0 && <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1">{t.immediateRepeats.items.map((i) => <span key={i.merchant} className="flex items-center gap-1"><Addr a={i.merchant} /> +{i.afterEligibleSeconds} s <TxLink hash={i.tx} /></span>)}</span>}</p></li>
        <li className="plate rounded-xl p-4"><p className="silk">Activations in a narrow window</p><p className="tnum heading mt-1 text-4xl">{t.activationClusters.length}</p><p className="mt-1 text-xs text-mid">cluster{t.activationClusters.length === 1 ? "" : "s"} of {r.thresholds.clusterMin} or more activations, each within {r.thresholds.clusterWindowSeconds} s of the last.{t.activationClusters.map((c) => <span key={c.from} className="mt-2 block">{c.merchants.length} wallets from {fmtStamp(c.from)}, over {fmtSpan(c.spanSeconds)}{c.txs.map((x, i) => <span key={x}> <TxLink hash={x} label={`#${i + 1}`} /></span>)}</span>)}</p></li>
        <li className="plate rounded-xl p-4"><p className="silk">Payments near the end</p><p className="tnum heading mt-1 text-4xl">{t.nearEnd.count} of {t.nearEnd.of}</p><p className="mt-1 text-xs text-mid">qualifying payments ({pct(t.nearEnd.share)}) were in the last {r.thresholds.nearEndBps / 100}% of the window, from {fmtStamp(r.thresholds.nearEndFrom)}.</p></li>
        <li className="plate rounded-xl p-4"><p className="silk">Payments before eligibility</p><p className="tnum heading mt-1 text-4xl">{t.earlyRepeats.complete ? t.earlyRepeats.count : `at least ${t.earlyRepeats.count}`}</p><p className="mt-1 text-xs text-mid">additional payments to a wallet before its repeat interval had passed. They are recorded but do not count.{!t.earlyRepeats.complete && " Event history is incomplete, so this is a lower bound."}</p></li>
      </ul>
    </Section>
  );
}

function Funding({ v, r }: { v: ProgramView; r: IntegrityReport }) {
  const { read } = useWallet();
  const [state, setState] = useState<{ phase: "idle" | "running" | "done"; result?: FundingResult }>({ phase: "idle" });
  const run = async () => {
    if (!read) return;
    setState({ phase: "running" });
    const token = await read.token().catch(() => undefined);
    const first = new Map<string, number>();
    for (const p of r.qualifying) { const k = p.payer.toLowerCase(); if (p.at !== undefined && (first.get(k) === undefined || p.at < first.get(k)!)) first.set(k, p.at); }
    const result = token
      ? await loadFundingRelations({ apiUrl: EXPLORER_API, token, payers: r.payers.filter((p) => first.has(p.payer.toLowerCase())).map((p) => ({ payer: p.payer, firstPaymentAt: first.get(p.payer.toLowerCase())! })), funder: v.program.terms.funder, builder: v.program.terms.beneficiary, merchants: v.roster })
      : noLookup(r.payers.length, "The settlement token could not be read, so no transfer index query was made.");
    setState({ phase: "done", result });
  };
  const res = state.result;
  return (
    <Section id="g-funding" title="Observable funding relationships" blurb="Whether the explorer's token-transfer index shows QUSDC moving to the payers from the funder, the builder, an enrolled merchant, or from one source shared by several payers. One step back only, never traced further.">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={run} disabled={state.phase === "running" || r.payers.length === 0 || !EXPLORER_API} data-testid="funding-lookup">{state.phase === "running" ? "Looking up…" : state.phase === "done" ? "Look up again" : "Look up funding relationships"}</Button>
        <p className="text-xs text-mid">{EXPLORER_API ? `Sends up to ${FUNDING_LIMITS.maxPayers} payer addresses, one request each, to the explorer. Nothing else is sent.` : "No explorer index is configured for this deployment."}</p>
      </div>
      {res && (
        <div className="flex flex-col gap-3" data-funding={res.status}>
          <p className="text-sm"><b>{res.status === "ready" ? "Every payer was inspected, within the bounds." : res.status === "partial" ? "Inspected in part. See what is missing below." : res.status === "unavailable" ? "Could not be checked." : "Not available here."}</b></p>
          <ul className="plate grid gap-x-6 gap-y-1 rounded-xl p-4 text-sm md:grid-cols-2" data-funding-coverage aria-label="Coverage of the funding lookup">
            <li>Payers with a qualifying payment: <b className="tnum">{res.coverage.payers}</b></li>
            <li>Asked about (limit {FUNDING_LIMITS.maxPayers}): <b className="tnum" data-n="asked">{res.coverage.asked}</b></li>
            <li>Inspected, with transfers read: <b className="tnum" data-n="matches">{res.coverage.withMatches}</b></li>
            <li>Inspected, no QUSDC transfer to them: <b className="tnum" data-n="empty">{res.coverage.empty}</b></li>
            <li>Inspected, more transfers than the {FUNDING_LIMITS.perPayerLimit} read: <b className="tnum" data-n="truncated">{res.coverage.truncated}</b></li>
            <li>Not inspected, explorer unavailable: <b className="tnum" data-n="unavailable">{res.coverage.failed.unavailable}</b></li>
            <li>Not inspected, rate limited: <b className="tnum" data-n="rate-limited">{res.coverage.failed.rateLimited}</b></li>
            <li>Not inspected, explorer returned an error: <b className="tnum" data-n="api-error">{res.coverage.failed.apiError}</b></li>
            <li>Not inspected, answer unreadable: <b className="tnum" data-n="malformed">{res.coverage.failed.malformed}</b></li>
            <li>Not inspected, beyond the limit: <b className="tnum" data-n="not-inspected">{res.coverage.notInspected}</b></li>
          </ul>
          {res.relations.length === 0 && res.status !== "unavailable" && res.status !== "off" && <p className="plate rounded-xl p-4 text-sm text-mid">{res.status === "ready" ? "No funding relationship appears in the transfers that were read." : "No funding relationship appears in the transfers that were read, but some payers were not fully inspected, so this is not a finding that there are none."}</p>}
          {res.relations.map((x, i) => (
            <div key={i} className="plate rounded-xl p-4 text-sm" data-relation={x.kind}>
              {x.kind === "participant-funded-payer"
                ? <p><Addr a={x.source} /> <span className="text-mid">({x.role})</span> sent QUSDC to payer <Addr a={x.payer} /> {x.transfers.some((t) => t.sameTime) ? "at or before that payer's first qualifying payment here (a transfer in the same second cannot be ordered against it)." : "before that payer's first qualifying payment here."}</p>
                : <p><Addr a={x.source} /> sent QUSDC to {x.payers.length} payers at or before their first qualifying payments here (the index shows time, not order within one second): {x.payers.map((p) => <span key={p} className="mr-2"><Addr a={p} /></span>)}</p>}
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs">{x.transfers.slice(0, 4).map((t) => <span key={t.hash} className="flex items-center gap-1">{fmtAmount(t.value)} <TxLink hash={t.hash} /></span>)}</p>
            </div>
          ))}
          <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-mid">{res.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
    </Section>
  );
}

function Identity({ v, r, onNames }: { v: ProgramView; r: IntegrityReport; onNames: (n: Record<string, string | null>) => void }) {
  const [state, setState] = useState<{ phase: "idle" | "running" | "done"; names: Record<string, { name: string | null; failed: boolean }>; at?: number; ms?: number }>({ phase: "idle", names: {} });
  const wallets = useMemo(() => [...new Set([...v.roster.map((x) => x.toLowerCase()), ...r.payers.map((p) => p.payer.toLowerCase())])], [v.roster, r.payers]);
  const run = async () => {
    setState((s) => ({ ...s, phase: "running" }));
    const t0 = Date.now();
    const names: Record<string, { name: string | null; failed: boolean }> = {};
    await Promise.all(wallets.map(async (a) => { names[a] = { name: await lookupQieId(a), failed: lookupFailed(a) }; }));
    setState({ phase: "done", names, at: Date.now(), ms: Date.now() - t0 });
    onNames(Object.fromEntries(Object.entries(names).map(([a, x]) => [a, x.name])));
  };
  const named = Object.values(state.names).filter((x) => x.name).length;
  const cohortNamed = v.roster.filter((a) => state.names[a.toLowerCase()]?.name).length;
  return (
    <Section id="g-identity" title="Identity evidence" blurb="QIE IDs registered to the cohort and the payers, where the public lookup knows them. A name is evidence about a wallet, not about a person, and many honest wallets have none.">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={run} disabled={state.phase === "running"} data-testid="identity-lookup">{state.phase === "running" ? "Looking up…" : state.phase === "done" ? "Look up again" : `Look up QIE IDs for ${wallets.length} wallets`}</Button>
        <p className="text-xs text-mid">Sends each wallet address to QIE&apos;s public read-only lookup, three at a time.</p>
      </div>
      {state.phase === "done" && (
        <div className="flex flex-col gap-3" data-identity>
          <p className="text-sm"><b>{cohortNamed} of {v.roster.length}</b> cohort wallets and <b>{named - cohortNamed}</b> other wallets have a QIE ID. Looked up {fmtStamp(Math.floor((state.at ?? 0) / 1000))} in {state.ms} ms. A wallet shown without a name has none, or the service could not say.</p>
          <ul className="plate flex max-h-72 flex-col divide-y divide-rule overflow-y-auto rounded-xl text-sm" tabIndex={0} aria-label="QIE IDs found">
            {wallets.filter((a) => state.names[a]?.name).map((a) => <li key={a} className="flex flex-wrap items-baseline gap-x-4 px-4 py-2"><b translate="no">{state.names[a].name}</b><Addr a={a} />{v.roster.some((x) => x.toLowerCase() === a) ? <span className="text-xs text-mid">enrolled merchant</span> : <span className="text-xs text-mid">payer</span>}</li>)}
            {named === 0 && <li className="px-4 py-3 text-mid">None of these wallets has a QIE ID that the lookup could verify.</li>}
          </ul>
        </div>
      )}
    </Section>
  );
}

function Interpretation() {
  return (
    <Section id="g-interpretation" title="What this shows, and what it does not">
      <div className="grid gap-4 md:grid-cols-3" data-interpretation>
        <div className="plate rounded-xl p-5"><h3 className="heading text-2xl">It establishes</h3><ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm"><li>Which wallets the contract has activated, and the exact payments that did it.</li><li>How the qualifying payments are spread across payers, amounts and time.</li><li>The reward each tier releases against the payments that unlock it.</li></ul></div>
        <div className="plate rounded-xl p-5"><h3 className="heading text-2xl">It does not establish</h3><ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm"><li>Unique people or businesses, genuine sales, organic demand or independent customers.</li><li>The absence of collusion, reimbursement, or common control of wallets.</li><li>That anyone behaved well or badly. There is no score and no label here.</li></ul></div>
        <div className="plate rounded-xl p-5"><h3 className="heading text-2xl">It cannot act</h3><ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm"><li>The contract is immutable. Nothing here can hold, reverse or reduce a tier that has been earned, and there is deliberately no button that pretends to.</li><li>It is for designing the next programme and inspecting the evidence behind this one.</li></ul></div>
      </div>
    </Section>
  );
}

/** The whole integrity analysis of one programme, in the order the evidence is best read. */
export function IntegrityView({ v }: { v: ProgramView }) {
  const r = useMemo(() => analyseIntegrity(v), [v]);
  const [names, setNames] = useState<Record<string, string | null>>({});
  const t = v.program.terms;
  const terms: Terms = { minAmount: t.minAmount, threshold1: t.threshold1, amount1: t.amount1, threshold2: t.threshold2, amount2: t.amount2 };
  return (
    <div className="flex flex-col gap-14" data-integrity>
      {r.limitations.length > 0 && v.history.status !== "ready" && <Note tone="warn">{r.limitations.filter((l) => /history/i.test(l)).join(" ")}</Note>}
      <Evidence r={r} />
      <Payers r={r} names={names} />
      <Activations r={r} />
      <Amounts r={r} />
      <Timing r={r} />
      <Section id="g-exposure" title="Funding exposure" blurb="The reward each tier releases against the gross payment volume that unlocks it. Fixed when the programme was created.">
        <ExposurePanel terms={terms} exposure={r.exposure} rosterSize={v.program.rosterSize} />
        <details className="plate rounded-xl p-4"><summary className="cursor-pointer text-sm font-semibold">If some payments were reimbursed (a hypothetical)</summary><SensitivityTable terms={terms} className="mt-3" /></details>
      </Section>
      <Funding v={v} r={r} />
      <Identity v={v} r={r} onNames={setNames} />
      <Interpretation />
      <section aria-labelledby="g-limits" className="flex flex-col gap-3">
        <h2 id="g-limits" className="heading text-3xl md:text-4xl">Limitations of this analysis</h2>
        <ul className="plate flex list-disc flex-col gap-2 rounded-xl py-5 pr-5 pl-9 text-sm" data-limitations>{r.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      </section>
    </div>
  );
}
