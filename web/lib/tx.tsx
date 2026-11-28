"use client";
import { useCallback, useRef, useState } from "react";
import type { Hash } from "viem";
import { explainError, TransactionReverted } from "../../helper";
import { useWallet } from "./wallet";

export type TxState =
  | { phase: "idle" }
  | { phase: "wallet"; label: string }
  | { phase: "pending"; hash: Hash; label: string }
  | { phase: "confirmed"; hash?: Hash; label: string }
  /** Nothing was sent (the wallet refused, or the call would have reverted), or it was mined and failed (`hash` is then set and gas was spent). */
  | { phase: "error"; message: string; hash?: Hash }
  /**
   * The wallet broadcast the transaction and then the page lost track of it (the receipt query failed or timed out). It may have been
   * mined, may still be pending, or may have been dropped. The page must not offer to send it again until the person has checked.
   */
  | { phase: "uncertain"; hash: Hash; label: string; message: string; checkedAt?: number; stillMissing?: boolean };

/** What the chain says about a transaction hash. `missing` means not mined (pending, dropped or not yet indexed). */
export type TxLookup = { kind: "success"; receipt: ReceiptLike } | { kind: "failed" } | { kind: "missing" } | { kind: "unreachable" };
/** The part of a receipt a caller needs to recover a result from (for example the programme id in a ProgramCreated log). */
export type ReceiptLike = { logs: readonly { address: string; topics: readonly string[]; data: string }[]; blockNumber?: string };

/**
 * One transaction's lifecycle: idle -> waiting for the wallet -> pending (hash known) -> confirmed | error | uncertain.
 *
 * No blind retries, ever. A failure before anything was broadcast is `error` ("nothing was sent"). A transaction that was mined and
 * failed is `error` with its hash. A failure AFTER a hash exists, other than a mined failure, is `uncertain`: sending again could
 * move the money twice, so only an explicit "check again" or an explicit "I checked, send a new one" moves on.
 */
export function useTx() {
  const { publicClient, assertCurrent } = useWallet();
  const [state, setState] = useState<TxState>({ phase: "idle" });
  const running = useRef(false);
  const run = useCallback(async <T,>(label: string, fn: (onHash: (h: Hash) => void) => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setState({ phase: "wallet", label });
    let last: Hash | undefined;
    try {
      // Right before anything is asked of the wallet: is it still on the account and network this page is showing?
      await assertCurrent();
      const r = await fn((h) => { last = h; setState({ phase: "pending", hash: h, label }); });
      setState({ phase: "confirmed", hash: last, label });
      return r;
    } catch (e) {
      if (e instanceof TransactionReverted) setState({ phase: "error", message: explainError(e), hash: e.hash });
      else if (last) setState({ phase: "uncertain", hash: last, label, message: "The transaction was sent, but this page could not confirm what happened to it." });
      else setState({ phase: "error", message: explainError(e) });
      return undefined;
    } finally {
      running.current = false;
    }
  }, [assertCurrent]);

  /** Asks the chain once what became of a hash. Never throws. */
  const lookup = useCallback(async (hash: Hash): Promise<TxLookup> => {
    try {
      const r = (await publicClient.request({ method: "eth_getTransactionReceipt", params: [hash] } as never)) as (ReceiptLike & { status?: string }) | null;
      if (!r) return { kind: "missing" };
      return r.status === "0x1" ? { kind: "success", receipt: r } : { kind: "failed" };
    } catch {
      return { kind: "unreachable" };
    }
  }, [publicClient]);

  /**
   * From `uncertain`: look the hash up again. Success becomes `confirmed`, then `onSuccess` gets the receipt, to recover a result (it may `reset()` if the receipt is not what was expected);
   * a failed receipt becomes `error`; anything else stays `uncertain` with a note that the chain could not say yet.
   */
  const recheck = useCallback(async (onSuccess?: (receipt: ReceiptLike) => void) => {
    const cur = state;
    if (cur.phase !== "uncertain") return;
    const r = await lookup(cur.hash);
    if (r.kind === "success") { setState({ phase: "confirmed", hash: cur.hash, label: cur.label }); onSuccess?.(r.receipt); }
    else if (r.kind === "failed") setState({ phase: "error", hash: cur.hash, message: "The transaction was mined but failed, so nothing moved. Gas was spent. Check the transaction on the explorer for the reason." });
    else setState({ ...cur, checkedAt: Date.now(), stillMissing: r.kind === "missing" });
  }, [state, lookup]);

  const reset = useCallback(() => setState({ phase: "idle" }), []);
  return { state, run, reset, recheck, busy: state.phase === "wallet" || state.phase === "pending" };
}
