"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "./wallet";
import { buildView, fingerprint, loadState, paidTotal, type ChainState, type ProgramView } from "./data";
import { historyLags, loadHistory, type History } from "./history";
import { parseId, U256_MAX } from "./ids";

export type ProgramState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean }
  | { status: "ready"; view: ProgramView };

/**
 * Loads a programme and keeps it fresh (every 20 s while the tab is visible).
 *
 * The page renders from contract state alone. Event history (activity list, transaction links, extra payments) is
 * fetched next, off the critical path, and only when state says something an event could describe has changed
 * or the list is behind state (an indexer that has not caught up yet).
 */
export function useProgram(idText: string): ProgramState & { refresh: () => Promise<void>; refreshing: boolean } {
  const { read } = useWallet();
  const [chain, setChain] = useState<ChainState>();
  const [history, setHistory] = useState<History>();
  const [historyFailed, setHistoryFailed] = useState(false);
  const [error, setError] = useState<{ message: string; notFound: boolean }>();
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  const historyRef = useRef<History | undefined>(undefined);
  const historyFor = useRef<string | undefined>(undefined);
  const historyBusy = useRef(false);
  // An index that stays behind state (or misses an event type) must not be asked every 20 s forever: after three
  // answers in a row that are still behind, ask again at most every two minutes.
  const lagFails = useRef(0);
  const lastAsked = useRef(0);

  const refreshHistory = useCallback(async (s: ChainState) => {
    if (!read || historyBusy.current) return;
    historyBusy.current = true;
    const fp = fingerprint(s);
    try {
      lastAsked.current = Date.now();
      const h = await loadHistory(read, s.id, historyRef.current);
      historyRef.current = h;
      historyFor.current = fp;
      lagFails.current = historyLags(h, paidTotal(s), s.program.activatedCount) ? lagFails.current + 1 : 0;
      if (alive.current) { setHistory(h); setHistoryFailed(false); }
    } catch {
      // Keep whatever list we already have; only report failure when there is nothing to show.
      if (alive.current && !historyRef.current) setHistoryFailed(true);
    } finally {
      historyBusy.current = false;
    }
  }, [read]);

  const refresh = useCallback(async () => {
    if (!read) return;
    if (!/^\d+$/.test(idText)) return setError({ message: "A programme ID is a whole number.", notFound: true });
    const programId = parseId(idText, U256_MAX);
    if (programId === undefined) return setError({ message: "No programme has this ID.", notFound: true }); // beyond uint256: cannot exist
    setRefreshing(true);
    try {
      const s = await loadState(read, programId);
      if (!alive.current) return;
      setChain(s);
      setError(undefined);
      const changed = !historyRef.current || historyFor.current !== fingerprint(s);
      const behind = historyLags(historyRef.current, paidTotal(s), s.program.activatedCount);
      const retryBehind = behind && (lagFails.current < 3 || Date.now() - lastAsked.current > 120_000);
      if (changed || retryBehind) void refreshHistory(s);
    } catch (e) {
      if (!alive.current) return;
      const text = String((e as Error).message ?? e);
      const notFound = /UnknownProgram/.test(text);
      setError({ notFound, message: notFound ? "No programme has this ID." : "The QIE RPC did not answer. The chain is fine; this is a connection problem." });
    } finally {
      if (alive.current) setRefreshing(false);
    }
  }, [read, idText, refreshHistory]);

  useEffect(() => {
    alive.current = true;
    // A different programme (or client) starts from nothing: never show one programme's history on another.
    historyRef.current = undefined;
    historyFor.current = undefined;
    lagFails.current = 0;
    lastAsked.current = 0;
    setChain(undefined);
    setHistory(undefined);
    setHistoryFailed(false);
    setError(undefined);
    if (!read) return;
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 20000);
    return () => { alive.current = false; clearInterval(t); };
  }, [read, refresh]);

  const view = useMemo(() => (chain ? buildView(chain, history, historyFailed) : undefined), [chain, history, historyFailed]);

  const state: ProgramState = !read ? { status: "unconfigured" }
    : view ? { status: "ready", view }
    : error ? { status: "error", message: error.message, notFound: error.notFound }
    : { status: "loading" };
  return { ...state, refresh, refreshing };
}
