"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { TxButton } from "@/components/tx/TxButton";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Note } from "@/components/ui/states";
import { GetQusdc } from "./GetQusdc";
import { chain, EXPLORER, FOOTFALL_ADDRESS, TOKEN_SYMBOL, txUrl } from "@/lib/config";
import { fmtAmount, short } from "@/lib/format";
import type { PolicyCheck } from "@/lib/policy";
import type { useTx } from "@/lib/tx";
import type { Evaluation } from "@/lib/wizard";
import { useWallet } from "@/lib/wallet";

export type Created = {
  id: bigint; hash: string; policyHash: string; approvalHash?: string;
  /** Read back from the contract after creation: the deposit it records. */
  funded?: bigint;
  /** The policy hash recomputed from the stored terms and roster, against the stored one. */
  check?: PolicyCheck;
  roster: readonly string[];
};

type Tx = ReturnType<typeof useTx>;

export function StageFund({ ev, approve, create, revoke, approved, approvedHere, balance, lacksFunds, canFund, onApprove, onCreate, onRevoke, onRecheckCreate, created, onRestart }: {
  ev: Evaluation; approve: Tx; create: Tx; revoke: Tx; approved: boolean; approvedHere: boolean; balance?: bigint; lacksFunds: boolean; canFund: boolean;
  onApprove: () => void; onCreate: () => void; onRevoke: () => void; onRecheckCreate: () => void; created?: Created; onRestart: () => void;
}) {
  const w = useWallet();
  const total = ev.call?.total ?? 0n;

  if (created) return <Success created={created} onRestart={onRestart} />;

  const connected = !!w.write && !w.wrongChain;
  const stuck = approved && create.state.phase === "error"; // an error here is a failure that is known: nothing was sent, or it was mined and reverted
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="f-do" className="flex flex-col gap-3">
        <h3 id="f-do" className="heading text-3xl">Two transactions, in your wallet</h3>
        <ol className="plate flex flex-col gap-2 rounded-xl p-5 text-sm">
          <li><b>1. Approve</b> exactly {fmtAmount(total)} for the Footfall contract ({FOOTFALL_ADDRESS ? <a className="link font-mono text-xs" href={`${EXPLORER}/address/${FOOTFALL_ADDRESS}`} target="_blank" rel="noreferrer">{short(FOOTFALL_ADDRESS)}</a> : "not configured"}) to take. Nothing moves yet.</li>
          <li><b>2. Create and fund</b> the programme. The contract takes the {fmtAmount(total)}, stores the terms and the cohort, and records a policy hash. This cannot be undone or edited.</li>
        </ol>
        <p className="text-sm text-mid">Nothing is repeated automatically. If a transaction fails, the page says what is known and waits for you.</p>
      </section>

      {!w.account && <Note tone="warn"><p>Connect the wallet that will fund the programme.</p><Button size="sm" className="mt-2" onClick={() => void w.connect()} data-testid="connect-fund">Connect wallet</Button></Note>}
      {w.account && w.wrongChain && <Note tone="warn">Your wallet is on another network. <button type="button" className="link" onClick={w.switchChain}>Switch to {chain.name}</button> to continue.</Note>}
      {lacksFunds && balance !== undefined && <Note tone="warn" ><b>Your wallet holds {fmtAmount(balance)}, which is less than the {fmtAmount(total)} deposit.</b> Add {TOKEN_SYMBOL} to the funder wallet, then come back; nothing here has been sent.<GetQusdc className="mt-3" /></Note>}

      <div className="flex max-w-xl flex-col gap-4" data-fund-actions>
        <TxButton variant="outline" size="lg" state={approve.state} disabled={!canFund || approved || total === 0n} onClick={onApprove} doneLabel="Approved" onRecheck={() => void approve.recheck()} onSendAgain={approve.reset} data-testid="approve">
          {approved ? "1. Approved" : `1. Approve ${fmtAmount(total)}`}
        </TxButton>
        <TxButton size="lg" state={create.state} disabled={!canFund || !approved} onClick={onCreate} doneLabel="Funded" onRecheck={onRecheckCreate} onSendAgain={create.reset} data-testid="create">
          2. Create and fund the programme
        </TxButton>
        <p className="text-xs text-mid">
          {approved && !approvedHere && approve.state.phase === "idle" ? "Your wallet has already approved this amount, so step 1 is done. " : ""}
          {!connected ? "The buttons unlock when your wallet is connected on the right network and the deposit is covered." : ""}
        </p>
      </div>

      {create.state.phase === "uncertain" && approved && (
        <section aria-labelledby="f-allow" className="plate flex max-w-xl flex-col gap-3 rounded-xl p-5" data-allowance data-allowance-state="unknown">
          <h3 id="f-allow" className="heading text-2xl">Your funding transaction has not been confirmed or ruled out</h3>
          <p className="text-sm">
            It was submitted, and this page cannot yet say whether the programme was created or the {fmtAmount(total)} was taken. Do not withdraw the approval or start again until you have checked the transaction above: if it was mined, the programme exists and the deposit is in escrow.
          </p>
        </section>
      )}
      {create.state.phase !== "uncertain" && (stuck || (approved && approvedHere)) && (
        <section aria-labelledby="f-allow" className="plate flex max-w-xl flex-col gap-3 rounded-xl p-5" data-allowance>
          <h3 id="f-allow" className="heading text-2xl">Your approval is still in place</h3>
          <p className="text-sm">
            {stuck
              ? "The creation transaction did not succeed, so no programme was created from it and the deposit was not taken. "
              : "You have approved the deposit but have not created the programme yet. "}
            The permission is for exactly {fmtAmount(total)} and only the Footfall contract can use it, and only to take a deposit for the programme you submit. You can press &ldquo;Create and fund&rdquo; again without approving again, or withdraw the permission now.
          </p>
          <TxButton variant="alarm" size="sm" state={revoke.state} onClick={onRevoke} doneLabel="Approval withdrawn" onRecheck={() => void revoke.recheck()} onSendAgain={revoke.reset} data-testid="revoke">
            Withdraw the approval (set it to 0)
          </TxButton>
        </section>
      )}
    </div>
  );
}

function Success({ created, onRestart }: { created: Created; onRestart: () => void }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const id = created.id.toString();
  const share = `${origin}/program/${id}`;
  const merchantLink = (a: string) => `${origin}/program/${id}/merchant?wallet=${a}`;
  const all = created.roster.map((a) => `${a}  ${merchantLink(a)}`).join("\n");
  return (
    <div className="flex flex-col gap-6" role="status" data-created>
      <div className="plate flex flex-col gap-4 rounded-xl p-6">
        <p className="silk flex items-center gap-2"><span aria-hidden className="led" data-kind="go" />Confirmed on-chain</p>
        <h3 className="heading text-5xl" data-created-id>Programme #{id} is live</h3>
        <dl className="grid gap-x-8 gap-y-2.5 text-sm md:grid-cols-[auto_1fr]">
          <dt className="text-mid">Funding confirmed</dt>
          <dd className="tnum font-semibold" data-created-funded>{created.funded !== undefined ? `${fmtAmount(created.funded)} (read back from the contract)` : "Reading the contract…"}</dd>
          <dt className="text-mid">Policy hash</dt>
          <dd className="break-all font-mono text-[0.8125rem]" data-created-hash>{created.policyHash}</dd>
          <dt className="text-mid">Recomputed</dt>
          <dd data-created-check>
            {!created.check ? "Checking…" : created.check.matches
              ? <span className="font-semibold text-go-ink">Matches. Recomputed from the stored terms and cohort, it equals the hash above.</span>
              : <span className="font-semibold text-alarm">Does not match. Recomputed {created.check.recomputed}. Do not rely on this programme until it is explained.</span>}
          </dd>
          <dt className="text-mid">Transactions</dt>
          <dd className="flex flex-col gap-1">
            {created.approvalHash && <a className="link inline-flex items-center gap-1" href={txUrl(created.approvalHash)} target="_blank" rel="noreferrer">Approval <ArrowUpRight className="size-3.5" aria-hidden /></a>}
            <a className="link inline-flex items-center gap-1" href={txUrl(created.hash)} target="_blank" rel="noreferrer">Creation and funding <ArrowUpRight className="size-3.5" aria-hidden /></a>
          </dd>
        </dl>
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link href={`/program/${id}`} data-testid="open-dashboard">Open the dashboard</Link></Button>
          <CopyButton value={share} label="Copy programme link" variant="outline" />
        </div>
        <p className="break-all text-xs text-mid" data-share-url>{share}</p>
      </div>

      <section aria-labelledby="f-links" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h3 id="f-links" className="heading text-3xl">Merchant onboarding links</h3>
          <CopyButton value={all} label="Copy all links" variant="outline" />
        </div>
        <p className="max-w-[68ch] text-sm text-mid">
          Send each merchant their own link. It opens the merchant workspace for this programme and tells them which wallet it was prepared for; the merchant connects that wallet, confirms they are enrolled, and creates invoices for customers to pay. The link only points at the page: it cannot enrol anyone, and a different wallet is never treated as this one.
        </p>
        <ol className="plate flex max-h-72 flex-col divide-y divide-rule overflow-y-auto rounded-xl" data-merchant-links tabIndex={0} aria-label="Merchant onboarding links">
          {created.roster.map((a, i) => (
            <li key={a} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
              <span className="flex items-baseline gap-3"><span className="tnum w-6 text-sm text-mid">{i + 1}</span><span translate="no" className="font-mono text-[0.8125rem]">{short(a)}</span></span>
              <CopyButton value={merchantLink(a)} label="Copy link" variant="ghost" />
            </li>
          ))}
        </ol>
      </section>

      <div><Button variant="quiet" onClick={onRestart}>Create another programme</Button></div>
    </div>
  );
}
