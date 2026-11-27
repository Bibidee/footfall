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
};

/**
 * One control, one transaction. The button itself carries the state: waiting for the wallet, pending
 * (a dashed bar marches along its base while the chain works), confirmed. Below it, a status line gives
 * the explorer link or, on failure, what went wrong and what to do.
 */
export function TxButton({ state, children, doneLabel, className, disabled, variant = "default", ...props }: Props) {
  const pending = state.phase === "wallet" || state.phase === "pending";
  const done = state.phase === "confirmed";
  return (
    <div className="flex flex-col gap-2">
      <Button
        {...props}
        variant={variant}
        disabled={disabled || pending || done}
        aria-busy={pending}
        className={cn("w-full overflow-hidden", done && "disabled:border-ink disabled:bg-ink disabled:text-paper", className)}
      >
        {done && <Check className="size-4" strokeWidth={2.5} aria-hidden />}
        <span key={state.phase} className="motion-safe:animate-label-in">
          {state.phase === "wallet" ? "Confirm in your wallet…" : state.phase === "pending" ? "Confirming on QIE…" : done ? (doneLabel ?? "Confirmed") : children}
        </span>
        {pending && (
          <span aria-hidden className="march inset-x-0 bottom-0 h-[3px] text-current" />
        )}
      </Button>
      <div aria-live="polite" className="min-h-5 text-sm">
        {state.phase === "pending" && (
          <a className="link inline-flex items-center gap-1" href={txUrl(state.hash)} target="_blank" rel="noreferrer">
            Sent. Watch it on the explorer <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        )}
        {state.phase === "confirmed" && state.hash && (
          <a className="link inline-flex items-center gap-1" href={txUrl(state.hash)} target="_blank" rel="noreferrer">
            Recorded on-chain. View transaction <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        )}
        {state.phase === "error" && (
          <p role="alert" className="text-alarm">
            <span className="font-semibold">Nothing was sent.</span> {state.message}
          </p>
        )}
      </div>
    </div>
  );
}
