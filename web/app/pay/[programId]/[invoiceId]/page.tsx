"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { TxButton } from "@/components/tx/TxButton";
import { Addr } from "@/components/ui/addr";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorPanel, Note } from "@/components/ui/states";
import { TOKEN_SYMBOL, chain, txUrl } from "@/lib/config";
import { findPaidTx } from "@/lib/history";
import { fmtStamp, fmtToken, fmtAmount } from "@/lib/format";
import { useTokenAccount } from "@/lib/token";
import { useTx } from "@/lib/tx";
import { useWallet } from "@/lib/wallet";

type Status = Awaited<ReturnType<NonNullable<ReturnType<typeof useWallet>["read"]>["getInvoiceStatus"]>>;
type Terms = { funder: string; beneficiary: string };

export default function Checkout({ params }: { params: Promise<{ programId: string; invoiceId: string }> }) {
  const { programId, invoiceId } = use(params);
  const w = useWallet();
  const [s, setS] = useState<Status>();
  const [terms, setTerms] = useState<Terms>();
  const [enrolledPayer, setEnrolledPayer] = useState(false);
  const [err, setErr] = useState<{ message: string; notFound?: boolean }>();
  const [paid, setPaid] = useState<{ tx?: string; at?: number }>();
  const approveTx = useTx();
  const payTx = useTx();
  const token = useTokenAccount();

  const load = useCallback(async () => {
    if (!w.read) return;
    if (!/^\d+$/.test(programId) || !/^\d+$/.test(invoiceId)) return setErr({ message: "This payment link is not valid.", notFound: true });
    try {
      const [status, prog] = await Promise.all([w.read.getInvoiceStatus(BigInt(programId), BigInt(invoiceId)), w.read.getProgram(BigInt(programId))]);
      setS(status);
      setTerms({ funder: prog.terms.funder, beneficiary: prog.terms.beneficiary });
      setErr(undefined);
    } catch (e) {
      const unknown = String(e).includes("UnknownProgram");
      setErr({ notFound: unknown, message: unknown ? "This programme does not exist." : "The QIE RPC did not answer. Nothing has been paid." });
    }
  }, [w.read, programId, invoiceId]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!w.read || !w.account) return setEnrolledPayer(false);
    w.read.isEnrolled(BigInt(programId), w.account).then(setEnrolledPayer).catch(() => setEnrolledPayer(false));
  }, [w.read, w.account, programId]);

  // Receipt for an invoice that was already paid when this link was opened.
  useEffect(() => {
    if (!w.read || !s?.paid || paid) return;
    findPaidTx(w.read, BigInt(programId), BigInt(invoiceId), Number(s.paidAt)).then((tx) => tx && setPaid({ tx, at: Number(s.paidAt) })).catch(() => undefined);
  }, [w.read, s, paid, programId, invoiceId]);

  if (!w.read) return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (err) return <ErrorPanel title={err.notFound ? "This payment link does not work" : "Could not read the invoice"} onRetry={err.notFound ? undefined : load}>{err.message}</ErrorPanel>;
  if (!s) return <div className="mx-auto max-w-lg flex flex-col gap-4" aria-busy="true"><Skeleton className="h-56 w-full" /><Skeleton className="h-12 w-full" /></div>;
  if (!s.exists) return <ErrorPanel title="This invoice does not exist">Check the link with the merchant who sent it. Nothing has been paid.</ErrorPanel>;

  const amount = s.amount;
  const needsApproval = token.allowance !== undefined && token.allowance < amount;
  const approved = approveTx.state.phase === "confirmed" || (token.allowance !== undefined && token.allowance >= amount);
  const lacksFunds = token.balance !== undefined && token.balance < amount;
  const me = w.account?.toLowerCase();
  const ineligible = !!me && (me === s.merchant.toLowerCase() || me === terms?.funder.toLowerCase() || me === terms?.beneficiary.toLowerCase() || enrolledPayer);
  const isPaid = s.paid || payTx.state.phase === "confirmed";
  const canPay = !!w.write && !w.wrongChain && !ineligible && !lacksFunds && s.payable;

  async function approve() {
    if (!w.write || !w.account) return;
    const ok = await approveTx.run("Approval", (onHash) => w.write!.ensureAllowance(w.account!, amount, { onHash }).then(() => true));
    if (ok) token.refresh();
  }
  async function pay() {
    if (!w.write) return;
    const r = await payTx.run("Payment", (onHash) => w.write!.payInvoice(BigInt(programId), BigInt(invoiceId), { onHash }));
    if (r) { setPaid({ tx: r.hash, at: Math.floor(Date.now() / 1000) }); load(); token.refresh(); }
  }

  const rows: [string, React.ReactNode][] = [
    ["Pay to", <Addr key="m" a={s.merchant} />],
    ["Token", `${TOKEN_SYMBOL}, 6 decimals`],
    ["Network", chain.name],
    ["Expires", fmtStamp(s.expiresAt)],
    ["Programme", <Link key="p" className="link" href={`/program/${programId}`}>#{programId}</Link>],
  ];

  return (
    <div className="mx-auto max-w-lg flex flex-col gap-6">
      <article className="receipt bg-paper px-5 pt-5 pb-9" aria-labelledby="ticket-title">
        <div className="flex items-start justify-between gap-3">
          <h1 id="ticket-title" className="text-sm text-mid">Invoice #{invoiceId}</h1>
          {isPaid && <span className="display mt-1 border-[1.5px] border-ink px-2 py-0.5 text-2xl motion-safe:animate-stamp-in">Paid</span>}
        </div>
        <p className="display tnum mt-1 text-[clamp(4.25rem,22vw,6.5rem)]">
          {fmtToken(amount)} <span className="heading text-3xl text-mid">{TOKEN_SYMBOL}</span>
        </p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-rule pt-4 text-sm">
          {rows.map(([k, val]) => (
            <div key={k} className="contents"><dt className="text-mid">{k}</dt><dd className="text-right">{val}</dd></div>
          ))}
          {isPaid && s.payer !== "0x0000000000000000000000000000000000000000" && (
            <div className="contents"><dt className="text-mid">Paid by</dt><dd className="text-right"><Addr a={s.payer} /></dd></div>
          )}
          {isPaid && (paid?.at || s.paidAt) ? (
            <div className="contents"><dt className="text-mid">Paid at</dt><dd className="text-right">{fmtStamp(paid?.at ?? s.paidAt)}</dd></div>
          ) : null}
        </dl>
        {isPaid && (
          <div className="mt-4 flex flex-col gap-2 border-t border-rule pt-4 text-sm">
            <p>The merchant received exactly {fmtAmount(amount)}. The contract recorded this payment as evidence for the programme.</p>
            {paid?.tx && (
              <a className="link inline-flex min-h-8 items-center gap-1" href={txUrl(paid.tx)} target="_blank" rel="noreferrer">
                View the transaction <ArrowUpRight className="size-3.5" aria-hidden />
              </a>
            )}
          </div>
        )}
      </article>

      {!isPaid && !s.payable && <Note tone="warn">This invoice can no longer be paid: the programme window has closed. Nothing was charged.</Note>}

      {!isPaid && s.payable && (
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-3 border-t border-ink bg-concrete px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0 md:static">
          {!w.account ? (
            <>
              <Button size="lg" className="w-full" onClick={w.connect}>Connect wallet to pay</Button>
              {w.error && <p role="alert" className="text-sm text-alarm">{w.error}</p>}
            </>
          ) : (
            <>
              {w.wrongChain && <Note tone="warn">Your wallet is on another network. <button className="link" onClick={w.switchChain}>Switch to {chain.name}</button></Note>}
              {ineligible && <Note tone="warn">This wallet cannot pay this invoice: merchants, the funder, the builder and enrolled wallets are excluded, so only real customers can create activation.</Note>}
              {lacksFunds && <Note tone="warn">Your wallet holds {fmtAmount(token.balance ?? 0n)}; this invoice needs {fmtToken(amount)}.</Note>}
              {needsApproval && !approved && (
                <TxButton variant="outline" size="lg" state={approveTx.state} disabled={!canPay} onClick={approve}>
                  1. Allow Footfall to take {fmtAmount(amount)}
                </TxButton>
              )}
              <TxButton size="lg" state={payTx.state} disabled={!canPay || (needsApproval && !approved)} onClick={pay} doneLabel="Paid">
                {needsApproval ? "2. " : ""}Pay {fmtAmount(amount)}
              </TxButton>
              {needsApproval && !approved && <p className="text-xs text-mid">Step 1 lets the contract move exactly {fmtAmount(amount)}. Step 2 pays the merchant.</p>}
              {token.balance !== undefined && <p className="text-xs text-mid">Your balance: {fmtAmount(token.balance)}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
