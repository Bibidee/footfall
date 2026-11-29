"use client";
import { ArrowUpRight, Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { txUrl } from "@/lib/config";
import type { TxState } from "@/lib/tx";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<typeof Button>, "children"> & {
  state: TxState;
  /** Label when idle. */
  children: ReactNode;
  /** Label after confirmation (the button stays disabled once it has done its job). */
  doneLabel?: string;
  /** From the "sent but not confirmed" state: look the transaction up again. */
  onRecheck?: () => void;
  /** From the "sent but not confirmed" state: the person has checked the explorer and says it did not go through. Only then may it be sent again. */
  onSendAgain?: () => void;
};

/**
 * One control, one transaction. The button itself carries the state: waiting for the wallet, pending
 * (a dashed bar marches along its base while the chain works), confirmed. Below it, a status line gives
 * the explorer link or, on failure, what went wrong and what to do.
 */
export function TxButton({ state, children, doneLabel, onRecheck, onSendAgain, className, disabled, variant = "default", ...props }: Props) {
  const pending = state.phase === "wallet" || state.phase === "pending";
  const done = state.phase === "confirmed";
  const uncertain = state.phase === "uncertain";
  return (
    <div className="flex flex-col gap-2">
      <Button
        {...props}
        variant={variant}
        disabled={disabled || pending || done || uncertain}
        aria-busy={pending}
        className={cn("w-full overflow-hidden", done && "disabled:border-ink disabled:bg-ink disabled:text-paper", className)}
      >
        {done && <Check className="size-4" strokeWidth={2.5} aria-hidden />}
        <span key={state.phase} className="motion-safe:animate-label-in">
          {state.phase === "wallet" ? "Confirm in your wallet…" : state.phase === "pending" ? "Confirming on QIE…" : uncertain ? "Submitted. Outcome not known yet" : done ? (doneLabel ?? "Confirmed") : children}
        </span>
        {pending && (
          <span aria-hidden className="march inset-x-0 bottom-0 h-[3px] text-current" />
        )}
      </Button>
      <div aria-live="polite" className="min-h-5 text-sm">
        {state.phase === "pending" && (
          <a className="link" href={txUrl(state.hash)} target="_blank" rel="noreferrer">
            Submitted. Waiting for confirmation: watch it on the explorer <ArrowUpRight className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
          </a>
        )}
        {state.phase === "confirmed" && state.hash && (
          <a className="link" href={txUrl(state.hash)} target="_blank" rel="noreferrer">
            Confirmed on-chain. View transaction <ArrowUpRight className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
          </a>
        )}
        {state.phase === "error" && !state.hash && state.kind === "rejected" && (
          <p role="alert" className="text-alarm" data-tx-kind="rejected"><span className="font-semibold">You declined in your wallet.</span> Nothing was sent. {state.message.replace(/^You declined[^.]*\.\s*/, "")}</p>
        )}
        {state.phase === "error" && !state.hash && state.kind === "simulation" && (
          <p role="alert" className="text-alarm" data-tx-kind="simulation"><span className="font-semibold">Not sent: the contract would refuse this.</span> {state.message} Nothing was submitted and no gas was spent.</p>
        )}
        {state.phase === "error" && !state.hash && state.kind !== "rejected" && state.kind !== "simulation" && (
          <p role="alert" className="text-alarm" data-tx-kind="other">
            <span className="font-semibold">No transaction hash came back.</span> {state.message} Nothing is known to have been sent, but check your wallet&rsquo;s activity before trying again.
          </p>
        )}
        {state.phase === "error" && state.hash && (
          <p role="alert" className="text-alarm" data-tx-kind="mined-revert">
            <span className="font-semibold">Mined, then reverted.</span> {state.message}{" "}
            <a className="link" href={txUrl(state.hash)} target="_blank" rel="noreferrer">View transaction <ArrowUpRight className="ml-1 inline size-3.5 align-[-2px]" aria-hidden /></a>
          </p>
        )}
        {state.phase === "uncertain" && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border-2 border-alarm bg-white p-3 text-ink" data-tx-uncertain data-restored={state.restored ? "yes" : undefined}>
            <p>
              <span className="font-semibold text-alarm">{state.restored ? "Recovered after interruption. " : ""}Check this transaction before doing anything else.</span> {state.message} It may have been mined, may still be pending, or may have been dropped, and this page cannot tell which. Sending a new one could move the money twice.
            </p>
            <p className="text-xs text-mid">
              {state.stillMissing ? "The chain does not show it yet. " : ""}
              {state.checkedAt ? `Last checked ${new Date(state.checkedAt).toLocaleTimeString()}. ` : ""}
              Its hash is kept here: <span className="break-all font-mono">{state.hash}</span>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <a className="link" href={txUrl(state.hash)} target="_blank" rel="noreferrer">Open on the explorer <ArrowUpRight className="ml-1 inline size-3.5 align-[-2px]" aria-hidden /></a>
              {onRecheck && <Button type="button" size="sm" variant="outline" onClick={onRecheck}>Check this transaction again</Button>}
              {onSendAgain && state.stillMissing && state.checkedAt && <Button type="button" size="sm" variant="quiet" onClick={onSendAgain}>I have checked the explorer and it is not there: allow a new attempt</Button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
