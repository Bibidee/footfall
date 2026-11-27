"use client";
import { use, useCallback, useEffect, useState } from "react";
import { ConnectBar, NotConfigured, Notice, Addr, TxStatus, useTx } from "../../../../components/ui";
import { TOKEN_SYMBOL, chain, txUrl } from "../../../../lib/config";
import { fmtToken, fmtTime } from "../../../../lib/format";
import { useWallet } from "../../../../lib/wallet";

type Status = Awaited<ReturnType<NonNullable<ReturnType<typeof useWallet>["read"]>["getInvoiceStatus"]>>;

export default function Pay({ params }: { params: Promise<{ programId: string; invoiceId: string }> }) {
  const { programId, invoiceId } = use(params);
  const w = useWallet();
  const [s, setS] = useState<Status>();
  const [err, setErr] = useState<string>();
  const [receipt, setReceipt] = useState<string>();
  const tx = useTx();

  const load = useCallback(async () => {
    if (!w.read || !/^\d+$/.test(programId) || !/^\d+$/.test(invoiceId)) return;
    try { setS(await w.read.getInvoiceStatus(BigInt(programId), BigInt(invoiceId))); } catch (e) { setErr(String(e).includes("UnknownProgram") ? "Unknown programme." : (e as Error).message.split("\n")[0]); }
  }, [w.read, programId, invoiceId]);
  useEffect(() => { load(); }, [load]);

  if (!w.read) return <NotConfigured />;
  if (err) return <Notice tone="bad">{err}</Notice>;
  if (!s) return <p className="text-mute" aria-busy="true">Reading invoice…</p>;
  if (!s.exists) return <Notice tone="bad">This invoice does not exist.</Notice>;

  async function pay() {
    if (!w.write) return;
    const r = await tx.run("Payment", (onHash) => w.write!.payInvoice(BigInt(programId), BigInt(invoiceId), { onHash }));
    if (r) { setReceipt(r.hash); load(); }
  }

  const expired = !s.paid && !s.payable;
  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="card space-y-4">
        <p className="label">Invoice #{invoiceId} · programme #{programId}</p>
        <p className="text-4xl font-semibold tracking-tight">{fmtToken(s.amount)} <span className="text-lg font-normal text-mute">{TOKEN_SYMBOL}</span></p>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-mute">Pay to</dt><dd><Addr a={s.merchant} /></dd></div>
          <div className="flex justify-between gap-3"><dt className="text-mute">Token</dt><dd>{TOKEN_SYMBOL} (6 decimals)</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-mute">Network</dt><dd>{chain.name}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-mute">Expires</dt><dd>{fmtTime(s.expiresAt)}</dd></div>
        </dl>
        {s.paid ? <Notice tone="accent">Paid {fmtTime(s.paidAt)} by <Addr a={s.payer} />.</Notice>
          : expired ? <Notice tone="warn">This invoice can no longer be paid (outside the programme window).</Notice>
          : (<>
            <ConnectBar />
            {w.account && <button className="btn-accent w-full !py-3" disabled={tx.busy || w.wrongChain} onClick={pay}>Approve and pay {fmtToken(s.amount)} {TOKEN_SYMBOL}</button>}
            <p className="text-xs text-mute">You may be asked to approve {TOKEN_SYMBOL} first, then to confirm the payment. Merchants, the funder and the programme builder cannot pay.</p>
          </>)}
        <TxStatus state={tx.state} />
        {receipt && <Notice tone="accent"><b>Receipt.</b> <a className="underline" href={txUrl(receipt)} target="_blank" rel="noreferrer">View the transaction on the explorer</a></Notice>}
      </div>
    </div>
  );
}
