"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { PolicyHeader } from "../../../components/Terms";
import { Addr, Badge, ConnectBar, NotConfigured, Notice, TxStatus, useTx } from "../../../components/ui";
import { TOKEN_SYMBOL, txUrl } from "../../../lib/config";
import { loadProgram, type MerchantRow, type ProgramView } from "../../../lib/data";
import { fmtTime, fmtToken } from "../../../lib/format";
import { useWallet } from "../../../lib/wallet";

const TIER = ["Locked", "Earned", "Claimed", "Refunded"] as const;
const TONE = ["grey", "warn", "accent", "grey"] as const;

export default function Dashboard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useWallet();
  const [v, setV] = useState<ProgramView>();
  const [err, setErr] = useState<string>();
  const [open, setOpen] = useState<string>();
  const tx = useTx();

  const load = useCallback(async () => {
    if (!w.read || !/^\d+$/.test(id)) return;
    try { setV(await loadProgram(w.read, BigInt(id))); setErr(undefined); }
    catch (e) { setErr(/UnknownProgram/.test(String(e)) ? "No such programme." : (e as Error).message.split("\n")[0]); }
  }, [w.read, id]);
  useEffect(() => { load(); }, [load]);

  if (!w.read) return <NotConfigured />;
  if (err) return <Notice tone="bad">{err}</Notice>;
  if (!v) return <p className="text-mute" aria-busy="true">Reading contract state…</p>;

  const activated = v.program.activatedCount;
  const ended = v.now >= v.program.terms.end;
  const t = v.program.terms;
  const tiers = [
    { n: 1 as const, th: t.threshold1, amt: t.amount1, st: v.tiers[0] },
    { n: 2 as const, th: t.threshold2, amt: t.amount2, st: v.tiers[1] },
  ];
  async function act(kind: "claim" | "refund", n: 1 | 2) {
    if (!w.write) return;
    const r = await tx.run(`${kind === "claim" ? "Claim" : "Refund"} tier ${n}`, (onHash) => w.write![kind](BigInt(id), n, { onHash }));
    if (r) load();
  }
  const cost = (th: number) => 2n * t.minAmount * BigInt(th);

  return (
    <div className="space-y-6">
      <PolicyHeader v={v} />

      <div className="card flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Cohort progress</p>
          <p className="text-4xl font-semibold tracking-tight sm:text-5xl"><span className="text-accent">Activated {activated}</span> of {v.program.rosterSize} enrolled wallets</p>
          <p className="mt-1 text-sm text-mute">Activated = two settled invoices of at least the minimum, the second after the repeat interval.</p>
        </div>
        <Link href={`/program/${id}/merchant`} className="btn-ghost">Merchant view</Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {([["Earned (unclaimed)", v.escrow.earned], ["Locked", v.escrow.locked], ["Claimed", v.escrow.claimed], ["Refunded", v.escrow.refunded]] as const).map(([k, val]) => (
          <div key={k} className="card !p-4"><p className="label">{k}</p><p className="text-xl font-semibold">{fmtToken(val)} <span className="text-xs font-normal text-mute">{TOKEN_SYMBOL}</span></p></div>))}
      </div>

      <ConnectBar need={false} />
      <TxStatus state={tx.state} />
      <div className="grid gap-4 sm:grid-cols-2">
        {tiers.map(({ n, th, amt, st }) => (
          <div key={n} className="card space-y-3">
            <div className="flex items-center justify-between"><h3 className="font-semibold">Tier {n}</h3><Badge tone={TONE[st]}>{TIER[st]}</Badge></div>
            <p className="text-2xl font-semibold">{fmtToken(amt)} <span className="text-sm font-normal text-mute">{TOKEN_SYMBOL}</span></p>
            <p className="text-sm text-mute">Requires {th} activated wallets ({Math.min(activated, th)}/{th}).</p>
            <p className="text-xs text-mute">Minimum cost to force this tier: {fmtToken(cost(th))} {TOKEN_SYMBOL}.</p>
            {st === 1 && <button className="btn-accent w-full" disabled={!w.write || tx.busy || w.wrongChain} onClick={() => act("claim", n)}>Claim to builder</button>}
            {st === 0 && ended && <button className="btn-ghost w-full" disabled={!w.write || tx.busy || w.wrongChain} onClick={() => act("refund", n)}>Refund to funder</button>}
            {st === 0 && !ended && <p className="text-xs text-mute">Refundable to the funder only after the programme ends.</p>}
            {!w.write && (st === 1 || (st === 0 && ended)) && <p className="text-xs text-mute">Connect any wallet to trigger this (permissionless).</p>}
          </div>))}
      </div>

      <section className="card space-y-3">
        <h2 className="text-sm font-semibold">Enrolled wallets and evidence</h2>
        <ul className="divide-y divide-rule">
          {v.merchants.map((m) => <MerchantLine key={m.address} m={m} v={v} open={open === m.address} toggle={() => setOpen(open === m.address ? undefined : m.address)} />)}
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="text-sm font-semibold">Event log (read from chain)</h2>
        <ul className="space-y-1 text-xs">
          {v.events.slice().reverse().map((e, i) => (
            <li key={i} className="flex justify-between gap-3"><span>{e.name}</span><a className="mono underline" target="_blank" rel="noreferrer" href={txUrl(e.tx)}>block {e.block.toString()} ↗</a></li>))}
        </ul>
      </section>
    </div>
  );
}

function MerchantLine({ m, v, open, toggle }: { m: MerchantRow; v: ProgramView; open: boolean; toggle: () => void }) {
  const first = v.invoices.get(m.firstInvoiceId); const act = v.invoices.get(m.activationInvoiceId);
  return (
    <li className="py-3">
      <button className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={toggle} aria-expanded={open}>
        <span className="mono">{m.address}</span>
        <span className="flex items-center gap-2">
          {m.activated ? <Badge tone="accent">Activated</Badge> : m.firstPaidAt > 0n ? <Badge tone="warn">First payment recorded</Badge> : <Badge tone="grey">Enrolled</Badge>}
          <span aria-hidden>{open ? "−" : "+"}</span>
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-2 rounded-lg bg-paper p-3 text-sm">
          {m.firstPaidAt === 0n && <p className="text-mute">No qualifying payment recorded yet.</p>}
          {first && <Receipt label="Qualifying payment 1" inv={first} />}
          {m.activated && act && <Receipt label="Qualifying payment 2 (activation)" inv={act} />}
          {m.firstPaidAt > 0n && !m.activated && <p className="text-mute">Repeat counts after {fmtTime(m.firstPaidAt + v.program.terms.minGap)}.</p>}
        </div>)}
    </li>
  );
}

function Receipt({ label, inv }: { label: string; inv: { id: bigint; amount: bigint; payer: string; paidAt: bigint; paidTx?: `0x${string}` } }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_1fr]">
      <span className="text-mute">{label}</span>
      <span>Receipt #{inv.id.toString()} · {fmtToken(inv.amount)} {TOKEN_SYMBOL} · {fmtTime(inv.paidAt)} · payer <Addr a={inv.payer} />{" "}
        {inv.paidTx && <a className="underline" href={txUrl(inv.paidTx)} target="_blank" rel="noreferrer">transaction ↗</a>}</span>
    </div>
  );
}
