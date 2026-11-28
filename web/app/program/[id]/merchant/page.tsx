"use client";
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { keccak256, stringToBytes, zeroHash } from "viem";
import { Ledger } from "@/components/ledger/Ledger";
import { TxButton } from "@/components/tx/TxButton";
import { Addr } from "@/components/ui/addr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Qr } from "@/components/ui/qr";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorPanel, Note } from "@/components/ui/states";
import { TOKEN_SYMBOL } from "@/lib/config";
import { chainNowOf } from "@/lib/data";
import { shortId } from "@/lib/ids";
import { fmtDuration, fmtStamp, fmtToken, fmtTokenPlain, parseToken, fmtAmount } from "@/lib/format";
import { useTx } from "@/lib/tx";
import { useMerchantInvoices } from "@/lib/useMerchantInvoices";
import { useProgram } from "@/lib/useProgram";
import { useWallet } from "@/lib/wallet";

export default function MerchantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useWallet();
  const p = useProgram(id);
  const tx = useTx();
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [shown, setShown] = useState<bigint>();
  const [qrFor, setQrFor] = useState<bigint>();

  const v = p.status === "ready" ? p.view : undefined;
  useEffect(() => { if (v && amount === "") setAmount(fmtTokenPlain(v.program.terms.minAmount)); }, [v, amount]);

  const me = w.account?.toLowerCase();
  const mine = useMemo(() => v?.timelines.find((t) => t.address.toLowerCase() === me), [v, me]);
  // Only this wallet's own invoices are read, newest 25: the programme-wide invoice list is never loaded.
  const listing = useMerchantInvoices(id, mine ? w.account : undefined, v ? Number(v.program.invoiceCount) : undefined, shown, v?.fetchedAt);
  const invoices = listing.rows;

  if (p.status === "unconfigured") return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (p.status === "error") return <ErrorPanel title={p.notFound ? `Programme ${shortId(id)} does not exist` : "Could not read the programme"} onRetry={p.notFound ? undefined : p.refresh}>{p.message}</ErrorPanel>;
  if (!v) return <div className="flex min-h-[130dvh] flex-col gap-6" aria-busy="true"><Skeleton className="h-16 w-96 max-w-full" /><Skeleton className="h-40 w-full" /></div>;

  const min = v.program.terms.minAmount;
  const parsed = parseToken(amount);
  const amountError = amount === "" ? undefined : !parsed ? "Enter an amount with up to 6 decimals." : parsed < min ? `The minimum is ${fmtAmount(min)}.` : undefined;
  const ended = chainNowOf(v) >= v.end;
  const link = (iid: bigint) => `${window.location.origin}/pay/${id}/${iid}`;

  async function create() {
    if (!w.write || !parsed) return;
    const refHash = reference.trim() ? keccak256(stringToBytes(reference.trim())) : zeroHash;
    const r = await tx.run("Invoice created", (onHash) => w.write!.createInvoice(BigInt(id), parsed, refHash, { onHash }));
    if (r) {
      setShown(r.invoiceId); setReference(""); p.refresh();
      setTimeout(tx.reset, 2600); // let "Confirmed" be seen, then the form is ready for the next invoice
    }
  }

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-3">
        <p className="text-mid"><Link className="link" href={`/program/${id}`}>Programme #{id}</Link> · Merchant console</p>
        <h1 className="display text-[clamp(2.75rem,8vw,5.5rem)]">Get paid twice, a set time apart.</h1>
        <p className="max-w-[60ch] text-mid">Create an invoice from the enrolled wallet, share the link or QR code, and watch it appear on the ledger once a customer pays.</p>
      </header>

      {!w.account && (
        <div className="flex flex-wrap items-center gap-4 plate p-5">
          <p className="min-w-60 flex-1">Connect the wallet that is enrolled in this programme.</p>
          <Button onClick={w.connect}>Connect wallet</Button>
        </div>
      )}
      {w.account && w.wrongChain && <Note tone="warn">Your wallet is on another network. <button className="link" onClick={w.switchChain}>Switch network</button></Note>}
      {w.account && !mine && (
        <Note tone="warn">
          <b>This wallet is not enrolled.</b> <Addr a={w.account} /> is not on this programme&apos;s roster, so the contract will reject its invoices. The roster was fixed when the programme was funded.
        </Note>
      )}

      {mine && (
        <>
          <section aria-labelledby="progress" className="flex flex-col gap-4">
            <h2 id="progress" className="heading text-3xl md:text-4xl">Your activation</h2>
            <p className="max-w-[62ch]">
              {mine.activated ? <>You are activated: your second payment was recorded {fmtStamp(mine.activatedAt as number)}.</>
                : mine.firstPaidAt ? <>Your first payment was recorded {fmtStamp(mine.firstPaidAt)}. A repeat payment counts from <b>{fmtStamp(mine.repeatEligibleAt as number)}</b>; payments before then are recorded but do not count.</>
                : <>No payment is recorded yet. The first paid invoice starts the repeat interval.</>}
            </p>
            <Ledger v={v} rows={[mine]} tiers={false} />
          </section>

          <section aria-labelledby="create" className="grid gap-8 md:grid-cols-[minmax(0,26rem)_1fr]">
            <div className="flex flex-col gap-5">
              <h2 id="create" className="heading text-3xl md:text-4xl">Create an invoice</h2>
              {ended && <Note tone="warn">This programme has ended, so new invoices are not accepted.</Note>}
              <div className="flex flex-col gap-2">
                <Label htmlFor="amount">Amount ({TOKEN_SYMBOL})</Label>
                <Input id="amount" name="amount" enterKeyHint="done" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)}
                  aria-invalid={!!amountError} aria-describedby="amount-help" className="tnum" />
                <p id="amount-help" className={amountError ? "text-sm text-alarm" : "text-sm text-mid"}>
                  {amountError ?? `Minimum ${fmtAmount(min)}. The invoice expires when the programme ends, ${fmtStamp(v.end)}.`}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ref">Reference (optional)</Label>
                <Input id="ref" name="reference" enterKeyHint="done" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={reference} onChange={(e) => setReference(e.target.value)} aria-describedby="ref-help" />
                <p id="ref-help" className="text-sm text-mid">Only a hash of this text is stored on-chain. Keep the original yourself and never enter personal data.</p>
              </div>
              <TxButton state={tx.state} disabled={!w.write || w.wrongChain || ended || !parsed || !!amountError} onClick={create}>Create invoice</TxButton>
            </div>

            {shown !== undefined ? (
              <div className="flex flex-col gap-4 self-start plate p-5">
                <h3 className="heading text-2xl">Invoice #{shown.toString()} is ready to share</h3>
                <div className="flex flex-wrap gap-5">
                  <Qr value={link(shown)} />
                  <div className="min-w-0 flex-1 flex flex-col gap-3">
                    <p className="font-mono text-[0.8125rem] break-all">{link(shown)}</p>
                    <div className="flex flex-wrap gap-2">
                      <CopyButton value={link(shown)} label="Copy link" />
                      <Button asChild variant="quiet" size="sm"><Link href={`/pay/${id}/${shown}`}>Open checkout</Link></Button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 self-start">
                <h3 className="heading text-2xl">What happens next</h3>
                <ol className="border-t border-rule">
                  {[
                    ["Share", "Send the link or QR code to a customer."],
                    ["Pay", "The customer approves and pays through the contract. You receive the exact amount directly."],
                    ["Repeat", `After ${fmtDuration(v.minGap)}, a second paid invoice activates your wallet. Payments before then are recorded but do not count.`],
                  ].map(([t, d], i) => (
                    <li key={t} className="grid grid-cols-[2rem_1fr] items-center gap-x-4 border-b border-rule py-3 text-sm">
                      <span aria-hidden className="seq-pad grid size-8 place-items-center font-display text-lg font-extrabold text-ink" data-on="false">{i + 1}</span>
                      <span><b className="font-semibold">{t}.</b> <span className="text-mid">{d}</span></span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>

          <section aria-labelledby="invoices" className="flex flex-col gap-4">
            <h2 id="invoices" className="heading text-3xl md:text-4xl">Your invoices</h2>
            {invoices.length === 0 ? (
              <p className="border-y border-rule py-6 text-mid">
                {listing.status === "loading" ? "Reading your invoices from the chain…"
                  : listing.status === "error" ? "Your invoices could not be loaded. Invoices you create are still valid; try again in a moment."
                  : "No invoices yet. The first one you create will appear here."}
              </p>
            ) : (
              <ul className="border-t border-rule">
                {invoices.map((i) => (
                  <li key={i.id.toString()} className="border-b border-rule py-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <span className="min-w-28 whitespace-nowrap font-semibold">Invoice #{i.id.toString()}</span>
                      <span className="tnum w-32">{fmtAmount(i.amount)}</span>
                      <span className="flex-1 text-sm text-mid">{i.paid ? `Paid ${fmtStamp(i.paidAt)}` : "Awaiting payment"}</span>
                      {i.paid ? <Badge kind="go">Paid</Badge> : (
                        <span className="flex gap-2">
                          <CopyButton value={link(i.id)} label="Copy link" />
                          <Button variant="quiet" size="sm" aria-expanded={qrFor === i.id} onClick={() => setQrFor(qrFor === i.id ? undefined : i.id)}>{qrFor === i.id ? "Hide QR" : "Show QR"}</Button>
                        </span>
                      )}
                    </div>
                    {qrFor === i.id && !i.paid && <div className="mt-3"><Qr value={link(i.id)} size={148} /></div>}
                  </li>
                ))}
              </ul>
            )}
            {listing.total > invoices.length && (
              <p className="text-sm text-mid">Showing your newest {invoices.length} of {listing.total} invoices.</p>
            )}
            {!listing.complete && <p className="text-sm text-mid">The explorer returned its maximum number of results, so older invoices may not be listed.</p>}
          </section>
        </>
      )}
    </div>
  );
}
