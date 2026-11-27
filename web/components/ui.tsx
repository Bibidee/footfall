"use client";
import Link from "next/link";
import { useCallback, useState, type ReactNode } from "react";
import type { Hash } from "viem";
import { explainError } from "../../helper";
import { addrUrl, chain, txUrl } from "../lib/config";
import { short } from "../lib/format";
import { useWallet } from "../lib/wallet";

export function Addr({ a, full }: { a: string; full?: boolean }) {
  return (
    <a href={addrUrl(a)} target="_blank" rel="noreferrer" className="mono underline decoration-rule underline-offset-2 hover:decoration-ink" title={a}>
      {full ? a : short(a)}
    </a>
  );
}

export function Badge({ tone, children }: { tone: "accent" | "grey" | "warn" | "bad" | "ink"; children: ReactNode }) {
  const c = { accent: "bg-accent-soft text-accent", grey: "bg-rule/60 text-mute", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", ink: "bg-ink text-paper" }[tone];
  return <span className={`badge ${c}`}>{children}</span>;
}

export function Notice({ tone = "grey", children }: { tone?: "grey" | "warn" | "bad" | "accent"; children: ReactNode }) {
  const c = { grey: "border-rule bg-card text-mute", warn: "border-warn/30 bg-warn-soft text-warn", bad: "border-bad/30 bg-bad-soft text-bad", accent: "border-accent/30 bg-accent-soft text-accent" }[tone];
  return <div role={tone === "bad" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export type TxState = { phase: "idle" } | { phase: "pending"; hash?: Hash; label: string } | { phase: "confirmed"; hash?: Hash; label: string } | { phase: "error"; message: string };

/** Every write shows pending, confirmed and an explorer link. No blind retries: errors need a fresh click. */
export function useTx() {
  const [state, setState] = useState<TxState>({ phase: "idle" });
  const run = useCallback(async <T,>(label: string, fn: (onHash: (h: Hash) => void) => Promise<T>): Promise<T | undefined> => {
    setState({ phase: "pending", label });
    let last: Hash | undefined;
    try {
      const r = await fn((h) => { last = h; setState({ phase: "pending", label, hash: h }); });
      setState({ phase: "confirmed", label, hash: last });
      return r;
    } catch (e) {
      setState({ phase: "error", message: explainError(e) });
      return undefined;
    }
  }, []);
  return { state, run, reset: () => setState({ phase: "idle" }), busy: state.phase === "pending" };
}

export function TxStatus({ state }: { state: TxState }) {
  if (state.phase === "idle") return null;
  if (state.phase === "error") return <Notice tone="bad"><strong>Not sent / failed:</strong> {state.message}</Notice>;
  const done = state.phase === "confirmed";
  return (
    <Notice tone={done ? "accent" : "warn"}>
      <span className="font-medium">{done ? "Confirmed" : "Pending"}: {state.label}.</span>{" "}
      {state.hash && <a className="underline" href={txUrl(state.hash)} target="_blank" rel="noreferrer">View on explorer</a>}
      {!done && !state.hash && " Confirm in your wallet…"}
    </Notice>
  );
}

export function ConnectBar({ need = true }: { need?: boolean }) {
  const w = useWallet();
  if (w.account && !w.wrongChain) return null;
  return (
    <div className="space-y-2">
      {w.wrongChain && (
        <Notice tone="warn">
          Your wallet is on a different network. <button className="underline" onClick={w.switchChain}>Switch to {chain.name}</button>
        </Notice>
      )}
      {!w.account && need && (
        <button className="btn-primary" onClick={w.connect}>Connect wallet</button>
      )}
      {w.error && <Notice tone="bad">{w.error}</Notice>}
    </div>
  );
}

export function NotConfigured() {
  return (
    <Notice tone="warn">
      No Footfall contract is configured. Set <span className="mono">NEXT_PUBLIC_FOOTFALL_ADDRESS</span> (and the deploy block) after deployment.
    </Notice>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const w = useWallet();
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule py-4">
        <Link href="/" className="text-lg font-semibold tracking-tight">Footfall</Link>
        <nav className="flex items-center gap-4 text-sm text-mute">
          <Link href="/create" className="hover:text-ink">Create programme</Link>
          <Link href="/integrate" className="hover:text-ink">Integrate</Link>
          {w.account ? (
            <span className="mono rounded-full border border-rule bg-card px-3 py-1 text-ink">{short(w.account)}</span>
          ) : (
            <button className="btn-ghost !py-1.5" onClick={w.connect}>Connect wallet</button>
          )}
        </nav>
      </header>
      <main className="flex-1 py-8">{children}</main>
      <footer className="border-t border-rule py-6 text-xs leading-relaxed text-mute">
        Footfall proves policy compliance by enrolled wallets, not personhood or organic demand. Not audited. {chain.name}.
      </footer>
    </div>
  );
}
