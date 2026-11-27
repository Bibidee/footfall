"use client";
import { useCallback, useRef, useState } from "react";
import type { Hash } from "viem";
import { explainError } from "../../helper";

export type TxState =
  | { phase: "idle" }
  | { phase: "wallet"; label: string }
  | { phase: "pending"; hash: Hash; label: string }
  | { phase: "confirmed"; hash?: Hash; label: string }
  | { phase: "error"; message: string };

/**
 * One transaction's lifecycle: idle -> waiting for the wallet -> pending (hash known) -> confirmed | error.
 * No blind retries: after an error the caller must press the control again.
 */
export function useTx() {
  const [state, setState] = useState<TxState>({ phase: "idle" });
  const running = useRef(false);
  const run = useCallback(async <T,>(label: string, fn: (onHash: (h: Hash) => void) => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setState({ phase: "wallet", label });
    let last: Hash | undefined;
    try {
      const r = await fn((h) => { last = h; setState({ phase: "pending", hash: h, label }); });
      setState({ phase: "confirmed", hash: last, label });
      return r;
    } catch (e) {
      setState({ phase: "error", message: explainError(e) });
      return undefined;
    } finally {
      running.current = false;
    }
  }, []);
  const reset = useCallback(() => setState({ phase: "idle" }), []);
  return { state, run, reset, busy: state.phase === "wallet" || state.phase === "pending" };
}
