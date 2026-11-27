"use client";
import QRCode from "qrcode";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { Addr, Badge, ConnectBar, NotConfigured, Notice, TxStatus, useTx } from "../../../../components/ui";
import { TOKEN_SYMBOL } from "../../../../lib/config";
import { loadProgram, type ProgramView } from "../../../../lib/data";
import { fmtTime, fmtToken, parseToken } from "../../../../lib/format";
import { useWallet } from "../../../../lib/wallet";

export default function Merchant({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useWallet();
  const [v, setV] = useState<ProgramView>();
  const [err, setErr] = useState<string>();
  const [amt, setAmt] = useState("1");
  const [created, setCreated] = useState<bigint>();
  const [qr, setQr] = useState<string>();
  const tx = useTx();

  const load = useCallback(async () => {
    if (!w.read) return;
    try { setV(await loadProgram(w.read, BigInt(id))); } catch (e) { setErr((e as Error).message.split("\n")[0]); }
  }, [w.read, id]);
  useEffect(() => { load(); }, [load]);

  const link = (iid: bigint) => `${window.location.origin}/pay/${id}/${iid}`;
  useEffect(() => { if (created !== undefined) QRCode.toDataURL(link(created), { margin: 1, width: 220 }).then(setQr); }, [created]); // eslint-disable-line

  if (!w.read) return <NotConfigured />;
  if (err) return <Notice tone="bad">{err}</Notice>;
  if (!v) return <p className="text-mute" aria-busy="true">Reading contract state…</p>;

  const me = w.account?.toLowerCase();
  const mine = v.merchants.find((m) => m.address.toLowerCase() === me);
  const myInvoices = [...v.invoices.values()].filter((i) => i.merchant.toLowerCase() === me).sort((a, b) => Number(b.id - a.id));
  const min = v.program.terms.minAmount;
  const parsed = parseToken(amt);

  async function create() {
    if (!w.write || !parsed) return;
    const r = await tx.run("Invoice created", (onHash) => w.write!.createInvoice(BigInt(id), parsed, undefined, { onHash }));
    if (r) { setCreated(r.invoiceId); load(); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between"><h1 className="text-3xl font-semibold tracking-tight">Merchant view · programme #{id}</h1>
        <Link className="btn-ghost" href={`/program/${id}`}>Dashboard</Link></div>
      <ConnectBar />
      {w.account && !mine && <Notice tone="warn">This wallet (<Addr a={w.account} />) is not enrolled in this programme, so the contract will reject invoices from it.</Notice>}

      {mine && (
        <div className="card space-y-1">
          <p className="label">Activation progress</p>
          {mine.activated ? <p><Badge tone="accent">Activated</Badge> Your second qualifying payment was recorded {fmtTime(mine.activatedAt)}.</p>
            : mine.firstPaidAt > 0n ? <p>First payment recorded {fmtTime(mine.firstPaidAt)}; a repeat payment counts after <b>{fmtTime(mine.firstPaidAt + v.program.terms.minGap)}</b>.</p>
            : <p className="text-mute">No payment recorded yet. Create an invoice and share the link.</p>}
        </div>)}

      <div className="card space-y-3">
        <h2 className="text-sm font-semibold">Create an invoice</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div><label className="label" htmlFor="amt">Amount ({TOKEN_SYMBOL}, minimum {fmtToken(min)})</label>
            <input id="amt" className="input max-w-[12rem]" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
          <button className="btn-primary" disabled={!w.write || !parsed || parsed < min || tx.busy || w.wrongChain} onClick={create}>Create invoice</button>
        </div>
        <TxStatus state={tx.state} />
        {created !== undefined && (
          <div className="flex flex-wrap items-center gap-4 rounded-lg bg-paper p-3 text-sm">
            {qr && /* eslint-disable-next-line @next/next/no-img-element */ <img src={qr} alt="Payment link QR code" width={140} height={140} />}
            <div className="space-y-2"><p>Invoice #{created.toString()} is ready. Share this link:</p>
              <p className="mono break-all">{link(created)}</p>
              <button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(link(created))}>Copy link</button></div>
          </div>)}
      </div>

      <div className="card space-y-2">
        <h2 className="text-sm font-semibold">Your invoices</h2>
        {myInvoices.length === 0 && <p className="text-sm text-mute">None yet.</p>}
        <ul className="divide-y divide-rule text-sm">
          {myInvoices.map((i) => (
            <li key={i.id.toString()} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>#{i.id.toString()} · {fmtToken(i.amount)} {TOKEN_SYMBOL}</span>
              <span className="flex items-center gap-3">{i.paid ? <Badge tone="accent">Paid {fmtTime(i.paidAt)}</Badge> : <Badge tone="grey">Unpaid</Badge>}
                {!i.paid && <a className="underline" href={`/pay/${id}/${i.id}`}>link</a>}</span>
            </li>))}
        </ul>
      </div>
    </div>
  );
}
