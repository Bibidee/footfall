"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { gasLimitFor } from "../../../../../../helper";
import { TxButton } from "@/components/tx/TxButton";
import { GetQusdc } from "@/components/wizard/GetQusdc";
import { Addr } from "@/components/ui/addr";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorPanel, Note } from "@/components/ui/states";
import { TOKEN_SYMBOL, chain, txUrl } from "@/lib/config";
import { findPaidTx } from "@/lib/history";
import { parseId, U64_MAX, U256_MAX } from "@/lib/ids";
import { fmtNative, fmtStamp, fmtToken, fmtAmount } from "@/lib/format";
import { useQieId } from "@/lib/qieid";
import { useTokenAccount } from "@/lib/token";
import { useTx } from "@/lib/tx";
import { useGasReadiness } from "@/lib/useFunding";
import { useWallet } from "@/lib/wallet";
import { cn } from "@/lib/utils";

type Status = Awaited<ReturnType<NonNullable<ReturnType<typeof useWallet>["read"]>["getInvoiceStatus"]>>;
type Terms = { funder: string; beneficiary: string };
type StepState = "done" | "current" | "todo" | "blocked";

/** The customer's way through, in order. Each step says whether it is done, next, waiting on an earlier one, or stuck and why. */
function Steps({ steps }: { steps: { label: string; state: StepState; detail?: string }[] }) {
  return (
    <ol className="plate flex flex-col divide-y divide-rule rounded-xl px-4" aria-label="Steps to pay" data-steps>
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-start gap-3 py-3" data-step-state={s.state}>
          <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-[28%] border-2 text-xs font-bold",
            s.state === "done" && "border-go bg-white text-go-ink", s.state === "current" && "border-ink bg-ink text-primary-foreground", s.state === "todo" && "border-rule bg-sunk text-mid", s.state === "blocked" && "border-alarm bg-white text-alarm")}>
            {s.state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
          </span>
          <div className="min-w-0">
            <p className={cn("text-sm", s.state === "current" || s.state === "blocked" ? "font-semibold" : "text-mid")}>{s.label}<span className="sr-only"> ({s.state === "done" ? "done" : s.state === "current" ? "next" : s.state === "blocked" ? "needs attention" : "later"})</span></p>
            {s.detail && <p className={cn("text-xs", s.state === "blocked" ? "text-alarm" : "text-mid")}>{s.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function Checkout({ params }: { params: Promise<{ programId: string; invoiceId: string }> }) {
  const { programId, invoiceId } = use(params);
  const w = useWallet();
  const [s, setS] = useState<Status>();
  const [terms, setTerms] = useState<Terms>();
  const [enrolledPayer, setEnrolledPayer] = useState(false);
  const [err, setErr] = useState<{ message: string; notFound?: boolean }>();
  const [paid, setPaid] = useState<{ tx?: string; at?: number }>();
  const approveTx = useTx("approve-qusdc");
  const payTx = useTx(`pay:${programId}:${invoiceId}`);
  const token = useTokenAccount();
  const merchantName = useQieId(s?.merchant);
  const gas = useGasReadiness(gasLimitFor("approve", 0n) + gasLimitFor("payInvoice", 0n));
  // The ids come from the address bar. They are validated once here, and everything below uses only the parsed values: a
  // mistyped or cut-off link must say "not valid", never throw while a wallet is connected.
  const pid = parseId(programId, U256_MAX);
  const iid = parseId(invoiceId, U64_MAX);

  const load = useCallback(async () => {
    if (!w.read) return;
    if (pid === undefined || iid === undefined) return setErr({ message: "This payment link is not valid.", notFound: true });
    try {
      const [status, prog] = await Promise.all([w.read.getInvoiceStatus(pid, iid), w.read.getProgram(pid)]);
      setS(status);
      setTerms({ funder: prog.terms.funder, beneficiary: prog.terms.beneficiary });
      setErr(undefined);
    } catch (e) {
      const unknown = String(e).includes("UnknownProgram");
      setErr({ notFound: unknown, message: unknown ? "This programme does not exist." : "The QIE RPC did not answer. Nothing has been paid." });
    }
  }, [w.read, pid, iid]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!w.read || !w.account || pid === undefined) return setEnrolledPayer(false);
    w.read.isEnrolled(pid, w.account).then(setEnrolledPayer).catch(() => setEnrolledPayer(false));
  }, [w.read, w.account, pid]);

  // Receipt for an invoice that was already paid when this link was opened.
  useEffect(() => {
    if (!w.read || !s?.paid || paid || pid === undefined || iid === undefined) return;
    findPaidTx(w.read, pid, iid, Number(s.paidAt)).then((tx) => tx && setPaid({ tx, at: Number(s.paidAt) })).catch(() => undefined);
  }, [w.read, s, paid, pid, iid]);

  if (!w.read) return <Note tone="warn">No Footfall contract is configured for this build.</Note>;
  if (err) return <ErrorPanel level={1} title={err.notFound ? "This payment link does not work" : "Could not read the invoice"} onRetry={err.notFound ? undefined : load}>{err.message}</ErrorPanel>;
  if (!s) return <div className="mx-auto max-w-lg flex flex-col gap-4" aria-busy="true"><Skeleton className="h-56 w-full" /><Skeleton className="h-12 w-full" /></div>;
  if (!s.exists) return <ErrorPanel level={1} title="This invoice does not exist">Check the link with the merchant who sent it. Nothing has been paid.</ErrorPanel>;

  const amount = s.amount;
  const needsApproval = token.allowance !== undefined && token.allowance < amount;
  const approved = approveTx.state.phase === "confirmed" || (token.allowance !== undefined && token.allowance >= amount);
  const lacksFunds = token.balance !== undefined && token.balance < amount;
  const noGas = gas.native !== undefined && gas.native === 0n;
  const lowGas = !noGas && gas.native !== undefined && gas.gasUpperBound !== undefined && gas.native < gas.gasUpperBound;
  const me = w.account?.toLowerCase();
  const ineligibleReason = !me ? undefined
    : me === s.merchant.toLowerCase() ? "This is the merchant's own wallet, and a merchant cannot pay its own invoice."
    : me === terms?.funder.toLowerCase() ? "This is the programme's funder, who cannot pay invoices of the programme it funds."
    : me === terms?.beneficiary.toLowerCase() ? "This is the programme's builder, who cannot pay invoices of the programme it is paid by."
    : enrolledPayer ? "This wallet is enrolled in the programme as a merchant, and enrolled merchants cannot pay each other's invoices."
    : undefined;
  const isPaid = s.paid || payTx.state.phase === "confirmed";
  const closed = !isPaid && !s.payable;
  const early = closed && s.now < s.startsAt;
  const canPay = !!w.write && !w.wrongChain && !ineligibleReason && !lacksFunds && !noGas && s.payable;

  async function approve() {
    if (!w.write || !w.account) return;
    const ok = await approveTx.run("Approval", (onHash) => w.write!.ensureAllowance(w.account!, amount, { onHash }).then(() => true));
    if (ok) { token.refresh(); void gas.refresh(); }
  }
  async function pay() {
    if (!w.write || pid === undefined || iid === undefined) return;
    const r = await payTx.run("Payment", (onHash) => w.write!.payInvoice(pid, iid, { onHash }));
    // The time shown on the receipt is the chain's (read back by load()), never this device's clock.
    if (r) { setPaid({ tx: r.hash }); load(); token.refresh(); void gas.refresh(); }
  }
  /** From "sent but not confirmed": if the payment turns out to have gone through, show its receipt. */
  const recheckPay = () => {
    const hash = payTx.state.phase === "uncertain" ? payTx.state.hash : undefined;
    void payTx.recheck(() => { setPaid({ tx: hash }); load(); token.refresh(); });
  };
  const paidAt = s.paidAt > 0n ? Number(s.paidAt) : paid?.at;

  const steps: { label: string; state: StepState; detail?: string }[] = [];
  const connected = !!w.account;
  const onNet = connected && !w.wrongChain;
  const fundsKnown = token.balance !== undefined;
  const fundsOk = fundsKnown && !lacksFunds && !noGas;
  steps.push({ label: "Connect your wallet", state: connected ? "done" : "current" });
  steps.push({ label: `Switch to ${chain.name}`, state: !connected ? "todo" : onNet ? "done" : "blocked", detail: connected && !onNet ? `Your wallet is on chain ${w.walletChainId ?? "?"}; this payment is on chain ${chain.id}.` : undefined });
  steps.push({ label: `Check your ${TOKEN_SYMBOL} and the network fee`, state: !onNet ? "todo" : fundsOk ? "done" : fundsKnown ? "blocked" : "current", detail: !onNet ? undefined : lacksFunds ? `You hold ${fmtAmount(token.balance ?? 0n)} and this invoice is ${fmtAmount(amount)}.` : noGas ? `Your wallet holds no ${chain.nativeCurrency.symbol}, which pays the network fee.` : undefined });
  if (needsApproval || approveTx.state.phase === "confirmed") steps.push({ label: `Allow Footfall to take ${fmtAmount(amount)}`, state: approved ? "done" : onNet && fundsOk && !ineligibleReason ? "current" : "todo", detail: approved ? undefined : "This only lets the contract move this one amount. Nothing is paid yet." });
  steps.push({ label: `Pay ${fmtAmount(amount)} to the merchant`, state: isPaid ? "done" : onNet && fundsOk && !ineligibleReason && (!needsApproval || approved) ? "current" : "todo" });
  steps.push({ label: "Receipt", state: isPaid ? "done" : "todo", detail: isPaid ? undefined : "Shown here once the payment is on-chain." });

  const rows: [string, React.ReactNode][] = [
    ["Pay to", <span key="m" className="flex flex-col items-end gap-0.5">{merchantName && <b translate="no">{merchantName}</b>}<Addr a={s.merchant} /></span>],
    ["Token", `${TOKEN_SYMBOL}, 6 decimals`],
    ["Network", `${chain.name} (chain ${chain.id})`],
    ["Expires", closed && !early ? `${fmtStamp(s.expiresAt)} (expired)` : fmtStamp(s.expiresAt)],
    ["Programme", <Link key="p" className="link" href={`/program/${programId}`}>#{programId}</Link>],
  ];

  return (
    <div className="mx-auto max-w-lg flex flex-col gap-6">
      <article className="receipt bg-paper px-5 pt-5 pb-9 shadow-plate" aria-labelledby="ticket-title" data-receipt={isPaid ? "paid" : "due"}>
        <div className="flex items-start justify-between gap-3">
          <h1 id="ticket-title" className="text-sm text-mid">Invoice #{invoiceId} · {isPaid ? "paid" : "amount due"}</h1>
          {isPaid && <span className="lcd mt-1 flex items-center gap-2 px-3 py-1.5 font-mono text-sm font-medium tracking-wide text-lcd-go uppercase motion-safe:animate-led-pop"><span aria-hidden className="size-2 rounded-full bg-lcd-go shadow-[0_0_8px_1px_rgba(74,222,157,0.6)]" />Paid</span>}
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
          {isPaid && paidAt ? (
            <div className="contents"><dt className="text-mid">Paid at</dt><dd className="text-right">{fmtStamp(paidAt)}</dd></div>
          ) : null}
        </dl>
        {isPaid && (
          <div className="mt-4 flex flex-col gap-2 border-t border-rule pt-4 text-sm" data-receipt-evidence>
            <p>The contract recorded <b>{fmtAmount(amount)}</b> as paid to the merchant. It only accepts a payment if the merchant&apos;s balance rose by exactly this amount, so this is the amount that was transferred.</p>
            {paid?.tx ? (
              <a className="link inline-flex min-h-8 items-center gap-1" href={txUrl(paid.tx)} target="_blank" rel="noreferrer">
                View the transaction <ArrowUpRight className="size-3.5" aria-hidden />
              </a>
            ) : <p className="text-xs text-mid">The transaction link could not be found just now; the payment itself is recorded on-chain.</p>}
          </div>
        )}
      </article>

      {!isPaid && (
        <p className="text-sm text-mid" data-eligibility>
          <b className="text-ink">Who can pay.</b> Any wallet except the merchant, the programme&apos;s funder and builder, and the programme&apos;s other enrolled merchants. That keeps merchants from paying themselves. {w.account && !ineligibleReason && s.payable ? "This wallet can pay." : ""}
        </p>
      )}

      {closed && !early && <Note tone="warn" ><b>This invoice has expired.</b> The programme it belongs to closed {fmtStamp(s.expiresAt)}, and an invoice cannot be paid after that. Nothing was charged. Ask the merchant whether a new programme is planned.</Note>}
      {early && <Note tone="warn"><b>This programme has not opened yet.</b> It opens {fmtStamp(s.startsAt)}. You can pay this invoice from then. Nothing was charged.</Note>}

      {!isPaid && s.payable && (
        <>
          <Steps steps={steps} />
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-3 border-t border-rule bg-concrete px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0 md:static">
            {!w.account ? (
              <Button size="lg" className="w-full" onClick={() => void w.connect()}>Connect wallet to pay</Button>
            ) : (
              <>
                {w.wrongChain && <Note tone="warn">Your wallet is on another network. <button className="link" onClick={w.switchChain}>Switch to {chain.name}</button></Note>}
                {ineligibleReason && <Note tone="warn" ><b>This wallet cannot pay this invoice.</b> {ineligibleReason} Open the link in a customer wallet instead.</Note>}
                {lacksFunds && <Note tone="warn">Your wallet holds {fmtAmount(token.balance ?? 0n)}; this invoice needs {fmtToken(amount)}. Add {TOKEN_SYMBOL} and come back. Nothing was charged.<GetQusdc className="mt-3" /></Note>}
                {noGas && <Note tone="warn">Your wallet holds no {chain.nativeCurrency.symbol}, which pays the network fee for every transaction. Add a little {chain.nativeCurrency.symbol} and come back.</Note>}
                {lowGas && <Note>Your wallet holds {fmtNative(gas.native!)} {chain.nativeCurrency.symbol}. The network fee is charged for what is used, usually far less than the worst case of about {fmtNative(gas.gasUpperBound!)} {chain.nativeCurrency.symbol}; if your wallet says it cannot pay the fee, add some {chain.nativeCurrency.symbol}.</Note>}
                {needsApproval && !approved && (
                  <TxButton variant="outline" size="lg" state={approveTx.state} disabled={!canPay} onClick={approve} onRecheck={() => void approveTx.recheck(() => token.refresh())} onSendAgain={approveTx.reset}>
                    1. Allow Footfall to take {fmtAmount(amount)}
                  </TxButton>
                )}
                <TxButton size="lg" state={payTx.state} disabled={!canPay || (needsApproval && !approved)} onClick={pay} doneLabel="Paid" onRecheck={recheckPay} onSendAgain={payTx.reset} data-testid="pay">
                  {needsApproval ? "2. " : ""}Pay {fmtAmount(amount)}
                </TxButton>
                {needsApproval && !approved && <p className="text-xs text-mid">Step 1 is only permission: it lets the contract move exactly {fmtAmount(amount)} later. Step 2 is the payment itself.</p>}
                {token.balance !== undefined && <p className="text-xs text-mid">Your balance: {fmtAmount(token.balance)}</p>}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
