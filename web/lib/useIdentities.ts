"use client";
import { useCallback, useState } from "react";
import { lookupFailed, lookupQieId } from "./qieid";

export type IdentityLookup = {
  phase: "idle" | "running" | "done";
  /** By lower-case address. `failed` separates "the service could not say" from "this wallet has no name". */
  names: Record<string, { name: string | null; failed: boolean }>;
  /** Wall clock (ms) when the lookup finished, and how long it took. */
  at?: number;
  ms?: number;
};

/**
 * QIE ID names for a set of wallets, looked up only when `run` is called: each address is sent to QIE's public read-only service,
 * three at a time (the limit lives in qieid.ts), so a page that only shows evidence never asks anyone anything on its own.
 * `wallets` must be a stable array (memoise it); lower-case addresses are the keys of the answer.
 */
export function useIdentityLookup(wallets: readonly string[]) {
  const [state, setState] = useState<IdentityLookup>({ phase: "idle", names: {} });
  const run = useCallback(async () => {
    setState((s) => ({ ...s, phase: "running" }));
    const t0 = Date.now();
    const names: IdentityLookup["names"] = {};
    await Promise.all(wallets.map(async (a) => { names[a] = { name: await lookupQieId(a), failed: lookupFailed(a) }; }));
    setState({ phase: "done", names, at: Date.now(), ms: Date.now() - t0 });
  }, [wallets]);
  return { state, run };
}
