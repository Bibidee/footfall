"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "./wallet";
import { loadProgram, type ProgramView } from "./data";

export type ProgramState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean }
  | { status: "ready"; view: ProgramView };

/** Loads a programme from the chain and keeps it fresh (every 20s while the tab is visible and the programme is live). */
export function useProgram(idText: string): ProgramState & { refresh: () => Promise<void>; refreshing: boolean } {
  const { read } = useWallet();
  const [state, setState] = useState<ProgramState>(read ? { status: "loading" } : { status: "unconfigured" });
  const alive = useRef(true);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    if (!read) return;
    if (!/^\d+$/.test(idText)) return setState({ status: "error", message: "A programme ID is a whole number.", notFound: true });
    setRefreshing(true);
    try {
      const view = await loadProgram(read, BigInt(idText));
      if (alive.current) setState({ status: "ready", view });
    } catch (e) {
      if (!alive.current) return;
      const text = String((e as Error).message ?? e);
      const notFound = /UnknownProgram/.test(text);
      setState((prev) =>
        prev.status === "ready" ? prev : { status: "error", notFound, message: notFound ? "No programme has this ID." : "The QIE RPC did not answer. The chain is fine; this is a connection problem." },
      );
    } finally {
      if (alive.current) setRefreshing(false);
    }
  }, [read, idText]);

  useEffect(() => {
    alive.current = true;
    if (!read) return setState({ status: "unconfigured" });
    setState((p) => (p.status === "ready" ? p : { status: "loading" }));
    refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 20000);
    return () => { alive.current = false; clearInterval(t); };
  }, [read, refresh]);

  return { ...state, refresh, refreshing };
}
