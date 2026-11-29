"use client";
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { keccak256, stringToBytes, zeroHash } from "viem";
import { gasLimitFor } from "../../../../../../helper";
import { Ledger } from "@/components/ledger/Ledger";
import { StatusBadge } from "@/components/programme/StatusBadge";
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
import { TOKEN_SYMBOL, chain } from "@/lib/config";
import { chainNowOf } from "@/lib/data";
import { statusOf } from "@/lib/discovery";
import { shortId } from "@/lib/ids";
import { fmtDuration, fmtNative, fmtStamp, fmtTokenPlain, parseToken, fmtAmount, short } from "@/lib/format";
import { useQieId } from "@/lib/qieid";
import { useTx } from "@/lib/tx";
import { useGasReadiness } from "@/lib/useFunding";
import { useMerchantInvoices } from "@/lib/useMerchantInvoices";
import { useProgram } from "@/lib/useProgram";
import { useWallet } from "@/lib/wallet";
import { cn } from "@/lib/utils";

type StepState = "done" | "current" | "todo";

/** Where the merchant is on the way from an invitation to a second payment. */
function Path({ steps }: { steps: { label: string; state: StepState; detail?: string }[] }) {
  return (
    <ol className="plate grid gap-x-6 gap-y-1 rounded-xl p-4 md:grid-cols-2 lg:grid-cols-4" aria-label="Your path through the programme" data-path>
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-start gap-3 py-2" data-step-state={s.state}>
          <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-[28%] border-2 text-xs font-bold", s.state === "done" && "border-go bg-white text-go-ink", s.state === "current" && "border-ink bg-ink text-primary-foreground", s.state === "todo" && "border-rule bg-sunk text-mid")}>
            {s.state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
          </span>
          <span className="min-w-0"><span className={cn("block text-sm", s.state === "current" ? "font-semibold" : s.state === "todo" ? "text-mid" : "")}>{s.label}<span className="sr-only"> ({s.state === "done" ? "done" : s.state === "current" ? "next" : "later"})</span></span>{s.detail && <span className="block text-xs text-mid">{s.detail}</span>}</span>
        </li>
      ))}
    </ol>
  );
}

export default function MerchantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useWallet();
  const p = useProgram(id);
  const tx = useTx(`invoice:${id}`);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [shown, setShown] = useState<bigint>();
  const [qrFor, setQrFor] = useState<bigint>();
  const [invited, setInvited] = useState<string>();
  const [canShare, setCanShare] = useState(false);
  const myName = useQieId(w.account);
  const gas = useGasReadiness(gasLimitFor("createInvoice", 0n));

  // The wallet an invitation link was prepared for (a hint to connect the right wallet; it never enrols anyone).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("wallet");
    if (q && /^0x[0-9a-fA-F]{40}$/.test(q)) setInvited(q);
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const v = p.status === "ready" ? p.view : undefined;
  useEffect(() => { if (v && amount === "") setAmount(fmtTokenPlain(v.program.terms.minAmount)); }, [v, amount]);

  const me = w.account?.toLowerCase();
  const mine = useMemo(() => v?.timelines.find((t) => t.address.toLowerCase() === me), [v, me]);
  // Only this wallet's own invoices are read, newest 25: the programme-wide invoice list is never loaded.
  const listing = useMerchantInvoices(id, mine ? w.account : undefined, v ? Number(v.program.invoiceCount) : undefined, shown, v?.fetchedAt);
  const invoices = listing.rows;

  if (p.status === "unconfigured") return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (p.status === "error") return <ErrorPanel level={1} title={p.notFound ? `Programme ${shortId(id)} does not exist` : "Could not read the programme"} onRetry={p.notFound ? undefined : p.refresh}>{p.message}</ErrorPanel>;
  if (!v) return <div className="flex min-h-[100dvh] flex-col gap-6" aria-busy="true"><Skeleton className="h-16 w-96 max-w-full" /><Skeleton className="h-40 w-full" /></div>;

  const terms = v.program.terms;
  const min = terms.minAmount;
  const parsed = parseToken(amount);
  const amountError = amount === "" ? undefined : !parsed ? "Enter an amount with up to 6 decimals." : parsed < min ? `The minimum is ${fmtAmount(min)}.` : undefined;
  const now = chainNowOf(v);
  const status = statusOf({ start: v.start, end: v.end }, now);
  const ended = status === "concluded";
  const notStarted = status === "upcoming";
  const noGas = gas.native !== undefined && gas.native === 0n;
  const lowGas = !noGas && gas.native !== undefined && gas.gasUpperBound !== undefined && gas.native < gas.gasUpperBound;
  const link = (iid: bigint) => `${window.location.origin}/pay/${id}/${iid}`;
  const wrongWallet = !!invited && !!me && invited.toLowerCase() !== me;
  const paidRows = invoices.filter((i) => i.paid);
  const pendingRows = invoices.filter((i) => !i.paid);
  const receivedKnown = paidRows.reduce((a, i) => a + i.amount, 0n);
  const receivedComplete = !!mine && paidRows.length >= mine.paidCount;

  async function create() {
    if (!w.write || !parsed) return;
    const refHash = reference.trim() ? keccak256(stringToBytes(reference.trim())) : zeroHash;
    const r = await tx.run("Invoice created", (onHash) => w.write!.createInvoice(BigInt(id), parsed, refHash, { onHash }));
    if (r) {
      setShown(r.invoiceId); setReference(""); p.refresh(); void gas.refresh();
      setTimeout(tx.reset, 2600); // let "Confirmed" be seen, then the form is ready for the next invoice
    }
  }
  const share = (iid: bigint) => navigator.share({ title: "Payment request", text: `Pay ${fmtAmount(parsed ?? min)} (${TOKEN_SYMBOL})`, url: link(iid) }).catch(() => undefined);

  const path: { label: string; state: StepState; detail?: string }[] = [
    { label: "Open your invitation", state: "done", detail: invited ? `Prepared for ${short(invited)}` : "You are here" },
    { label: "Connect your wallet", state: w.account ? "done" : "current", detail: w.account ? short(w.account) : undefined },
    { label: "Check your enrolment", state: !w.account ? "todo" : mine ? "done" : "current", detail: w.account && !mine ? "This wallet is not on the roster" : undefined },
    { label: "Create a payment request", state: !mine ? "todo" : listing.total > 0 || shown !== undefined ? "done" : "current" },
    { label: "Share it with a customer", state: !mine ? "todo" : (listing.total > 0 || shown !== undefined) ? (mine.firstPaidAt ? "done" : "current") : "todo" },
    { label: "See it paid", state: !mine ? "todo" : mine.firstPaidAt ? "done" : "todo", detail: mine?.firstPaidAt ? `First payment ${fmtStamp(mine.firstPaidAt)}` : undefined },
    { label: `Get paid again after ${fmtDuration(v.minGap)}`, state: !mine ? "todo" : mine.activated ? "done" : mine.firstPaidAt ? "current" : "todo", detail: mine?.activated ? "Activated" : mine?.repeatEligibleAt ? `Counts from ${fmtStamp(mine.repeatEligibleAt)}` : undefined },
    { label: "Review your invoices", state: !mine ? "todo" : listing.total > 0 ? "done" : "todo" },
  ];

  return (
    <div className="flex flex-col gap-12" data-merchant>
      <header className="flex flex-col gap-3">
        <p className="text-mid"><Link className="link" href={`/program/${id}`}>Programme #{id}</Link> · Merchant workspace · <StatusBadge status={status} className="text-sm" /></p>
        <h1 className="heading text-[clamp(2.5rem,7vw,5rem)]">Get paid twice, a set time apart.</h1>
        <p className="max-w-[62ch] text-lg text-mid">Create a payment request from your enrolled wallet, share the link or QR code, and watch it turn paid. You never handle a contract: customers pay you directly through it.</p>
      </header>

      <Path steps={path} />

      <section aria-labelledby="asks" className="grid gap-5 lg:grid-cols-[1fr_minmax(0,24rem)]">
        <div className="flex flex-col gap-3">
          <h2 id="asks" className="heading text-3xl md:text-4xl">What this programme asks of you</h2>
          <ul className="flex max-w-[66ch] list-disc flex-col gap-2 pl-5">
            <li>Be paid at least <b>{fmtAmount(min)}</b> in {TOKEN_SYMBOL} by a customer.</li>
            <li>Be paid again, at least <b>{fmtDuration(v.minGap)}</b> after the first payment. A second payment sooner is recorded but does not count.</li>
            <li>Both payments must happen between <b>{fmtStamp(v.start)}</b> and <b>{fmtStamp(v.end)}</b>.</li>
            <li>Customers pay from their own wallet. The merchants, the funder and the builder cannot pay these invoices.</li>
          </ul>
        </div>
        <dl className="plate flex flex-col gap-2 self-start rounded-xl p-4 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-mid">Wallet</dt><dd className="min-w-0 text-right">{w.account ? <span className="flex flex-col items-end">{myName && <b translate="no">{myName}</b>}<Addr a={w.account} /></span> : "Not connected"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-mid">Enrolment</dt><dd data-enrolment={!w.account ? "unknown" : mine ? "enrolled" : "no"}>{!w.account ? "Connect to check" : mine ? "Enrolled in this programme" : "Not enrolled"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-mid">Programme</dt><dd>{status === "upcoming" ? `Opens ${fmtStamp(v.start)}` : status === "active" ? `Open until ${fmtStamp(v.end)}` : `Closed ${fmtStamp(v.end)}`}</dd></div>
          {mine && <div className="flex justify-between gap-3"><dt className="text-mid">Activation</dt><dd data-activation>{mine.activated ? "Activated" : mine.firstPaidAt ? "One payment recorded" : "No payment yet"}</dd></div>}
        </dl>
      </section>

      {!w.account && (
        <div className="flex flex-wrap items-center gap-4 plate rounded-xl p-5">
          <p className="min-w-60 flex-1">{invited ? <>This invitation was prepared for <Addr a={invited} />. Connect that wallet to continue.</> : "Connect the wallet that is enrolled in this programme."}</p>
          <Button onClick={() => void w.connect()} data-testid="connect-merchant">Connect wallet</Button>
        </div>
      )}
      {w.account && w.wrongChain && <Note tone="warn" >Your wallet is on another network. <button className="link" onClick={w.switchChain}>Switch to {chain.name}</button> to create invoices.</Note>}
      {wrongWallet && <Note tone="warn" >This invitation was prepared for <Addr a={invited!} />, but you are connected with <Addr a={w.account!} />. Switch to the invited wallet in your wallet app, or continue if you meant to use this one.</Note>}
      {w.account && !mine && (
        <Note tone="warn">
          <b>This wallet is not enrolled.</b> <Addr a={w.account} /> is not on this programme&apos;s roster, so the contract will reject its invoices. The roster was fixed when the programme was funded and cannot be changed. If you expected to be enrolled, ask the programme&apos;s funder which wallet they listed.
        </Note>
      )}

      {mine && (
        <>
          <section aria-labelledby="progress" className="flex flex-col gap-4">
            <h2 id="progress" className="heading text-3xl md:text-4xl">Your activation</h2>
            <p className="max-w-[64ch]" data-activation-text>
              {mine.activated ? <>You are activated: your second payment was recorded {fmtStamp(mine.activatedAt as number)}.</>
                : mine.firstPaidAt ? <>Your first payment was recorded {fmtStamp(mine.firstPaidAt)}. A repeat payment counts from <b>{fmtStamp(mine.repeatEligibleAt as number)}</b>{now >= (mine.repeatEligibleAt as number) && !ended ? " (that time has passed: your next paid invoice activates you)" : ""}; payments before then are recorded but do not count.</>
                : <>No payment is recorded yet. The first paid invoice starts the repeat interval of {fmtDuration(v.minGap)}.</>}
              {!mine.activated && ended && " The programme has ended, so no further payments can count."}
            </p>
            <Ledger v={v} rows={[mine]} tiers={false} />
            <dl className="grid gap-3 sm:grid-cols-3" data-merchant-facts>
              <div className="plate rounded-xl p-4"><dt className="silk">First qualifying payment</dt><dd className="mt-1 text-lg font-semibold">{mine.firstPaidAt ? fmtStamp(mine.firstPaidAt) : "None yet"}</dd></div>
              <div className="plate rounded-xl p-4"><dt className="silk">Repeat counts from</dt><dd className="mt-1 text-lg font-semibold">{mine.activated ? "Done" : mine.repeatEligibleAt ? fmtStamp(mine.repeatEligibleAt) : "After the first payment"}</dd></div>
              <div className="plate rounded-xl p-4"><dt className="silk">Received so far</dt><dd className="mt-1 text-lg font-semibold">{receivedComplete || mine.paidCount === 0 ? fmtAmount(receivedKnown) : `at least ${fmtAmount(receivedKnown)}`}<span className="mt-1 block text-xs font-normal text-mid">{mine.paidCount} paid invoice{mine.paidCount === 1 ? "" : "s"} on the contract{receivedComplete || mine.paidCount === 0 ? "" : `; ${paidRows.length} counted here (older ones are outside the list below)`}.</span></dd></div>
            </dl>
          </section>

          <section aria-labelledby="create" className="grid gap-8 md:grid-cols-[minmax(0,26rem)_1fr]">
            <div className="flex flex-col gap-5">
              <h2 id="create" className="heading text-3xl md:text-4xl">Create a payment request</h2>
              {ended && <Note tone="warn">This programme has ended, so new invoices are not accepted.</Note>}
              {notStarted && <Note tone="warn">This programme opens {fmtStamp(v.start)}. Invoices can be created from then.</Note>}
              {noGas && <Note tone="warn">Your wallet holds no {chain.nativeCurrency.symbol}, which pays the network fee for creating an invoice. Add a little {chain.nativeCurrency.symbol} first.</Note>}
              {lowGas && <Note>Your wallet holds {fmtNative(gas.native!)} {chain.nativeCurrency.symbol}. Creating an invoice is charged for what it uses, usually much less than the worst case of about {fmtNative(gas.gasUpperBound!)}.</Note>}
              <div className="flex flex-col gap-2">
                <Label htmlFor="amount">Amount ({TOKEN_SYMBOL})</Label>
                <Input id="amount" name="amount" enterKeyHint="done" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)}
                  aria-invalid={!!amountError} aria-describedby="amount-help" className="tnum" />
                <p id="amount-help" className={amountError ? "text-sm text-alarm" : "text-sm text-mid"}>
                  {amountError ?? `Minimum ${fmtAmount(min)}. The invoice belongs to programme #${id} and expires when it ends, ${fmtStamp(v.end)}.`}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ref">Reference (optional)</Label>
                <Input id="ref" name="reference" enterKeyHint="done" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={reference} onChange={(e) => setReference(e.target.value)} aria-describedby="ref-help" />
                <p id="ref-help" className="text-sm text-mid"><b>Never enter personal or sensitive information.</b> Only a hash of this text is stored on-chain, but a hash of something guessable (a name, a phone number, an order number) can be guessed back. Keep the original yourself.</p>
              </div>
              <TxButton state={tx.state} disabled={!w.write || w.wrongChain || ended || notStarted || noGas || !parsed || !!amountError} onClick={create} onRecheck={() => void tx.recheck(() => p.refresh())} onSendAgain={tx.reset} data-testid="create-invoice">Create payment request</TxButton>
            </div>

            {shown !== undefined ? (
              <div className="flex flex-col gap-4 self-start plate rounded-xl p-5" data-invoice-ready>
                <h3 className="heading text-2xl">Invoice #{shown.toString()} is ready to share</h3>
                <div className="flex flex-wrap gap-5">
                  <Qr value={link(shown)} />
                  <div className="min-w-0 flex-1 flex flex-col gap-3">
                    <p className="font-mono text-[0.8125rem] break-all">{link(shown)}</p>
                    <div className="flex flex-wrap gap-2">
                      <CopyButton value={link(shown)} label="Copy link" />
                      {canShare && <Button variant="quiet" size="sm" onClick={() => void share(shown)}><Share2 aria-hidden /> Share</Button>}
                      <Button asChild variant="quiet" size="sm"><Link href={`/pay/${id}/${shown}`}>Open checkout</Link></Button>
                    </div>
                    <p className="text-xs text-mid">This page turns the invoice to Paid when the customer&apos;s payment is on-chain (it checks every 20 seconds).</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 self-start">
                <h3 className="heading text-2xl">What happens next</h3>
                <ol className="border-t border-rule">
                  {[
                    ["Share", "Send the link or QR code to a customer."],
                    ["Pay", "The customer approves and pays through the contract. You receive the exact amount directly in your wallet."],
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
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="invoices" className="heading text-3xl md:text-4xl">Your invoices</h2>
              {invoices.length > 0 && <p className="tnum text-sm text-mid" data-invoice-counts>{paidRows.length} paid · {pendingRows.length} awaiting payment{listing.total > invoices.length ? ` · newest ${invoices.length} of ${listing.total} shown` : ""}</p>}
            </div>
            {invoices.length === 0 ? (
              <p className="border-y border-rule py-6 text-mid">
                {listing.status === "loading" ? "Reading your invoices from the chain…"
                  : listing.status === "error" ? "Your invoices could not be loaded. Invoices you create are still valid; try again in a moment."
                  : "No invoices yet. The first one you create will appear here."}
              </p>
            ) : (
              <ul className="border-t border-rule">
                {invoices.map((i) => (
                  <li key={i.id.toString()} className="border-b border-rule py-3" data-invoice={i.paid ? "paid" : "pending"}>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <span className="min-w-28 whitespace-nowrap font-semibold">Invoice #{i.id.toString()}</span>
                      <span className="tnum w-32">{fmtAmount(i.amount)}</span>
                      <span className="flex-1 text-sm text-mid">{i.paid ? `Paid ${fmtStamp(i.paidAt)}` : ended ? "Expired unpaid" : `Created ${fmtStamp(i.createdAt)} · awaiting payment`}</span>
                      {i.paid ? <Badge kind="go">Paid</Badge> : ended ? <Badge kind="off">Expired</Badge> : (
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
            {!listing.complete && <p className="text-sm text-mid">The explorer returned its maximum number of results, so older invoices may not be listed.</p>}
          </section>
        </>
      )}
    </div>
  );
}
