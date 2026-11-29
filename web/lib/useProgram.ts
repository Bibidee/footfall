"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "./wallet";
import { buildView, fingerprint, loadState, paidTotal, type ChainState, type ProgramView } from "./data";
import { historyLags, loadHistory, type History } from "./history";
import { parseId, U256_MAX } from "./ids";
import { RefreshGate, type Stale, type Ticket } from "./refresh";

export type ProgramState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean }
  /** `stale` is set when the latest refresh failed and `view` is the last good read, from `stale.since`. */
  | { status: "ready"; view: ProgramView; stale?: Stale };

/**
 * Loads a programme and keeps it fresh (every 20 s while the tab is visible).
 *
 * The page renders from contract state alone, read at one snapshot block (see data.ts). Event history (activity list, transaction links,
 * extra payments) is fetched next, off the critical path, up to that same block, and only when state says something an event could
 * describe has changed or the list is behind state (an indexer that has not caught up yet).
 *
 * Every request carries a ticket (refresh.ts): a slow answer for a programme the visitor has left, from another contract, or from before
 * the latest reset is ignored. Overlapping refreshes join the one already running. If a refresh fails after one succeeded, the last good
 * read stays on screen, labelled stale with the time it was read; it is never silently presented as current.
 */
export function useProgram(idText: string): ProgramState & { refresh: () => Promise<void>; refreshing: boolean } {
  const { read } = useWallet();
  const [chain, setChain] = useState<ChainState>();
  const [history, setHistory] = useState<History>();
  const [historyFailed, setHistoryFailed] = useState(false);
  const [error, setError] = useState<{ message: string; notFound: boolean }>();
  const [stale, setStale] = useState<Stale>();
  const [refreshing, setRefreshing] = useState(false);
  const gate = useRef(new RefreshGate());
  const historyRef = useRef<History | undefined>(undefined);
  const historyFor = useRef<string | undefined>(undefined);
  const historyBusy = useRef(false);
  const lastGood = useRef<number | undefined>(undefined);
  // An index that stays behind state (or misses an event type) must not be asked every 20 s forever: after three
  // answers in a row that are still behind, ask again at most every two minutes.
  const lagFails = useRef(0);
  const lastAsked = useRef(0);

  const refreshHistory = useCallback(async (s: ChainState, t: Ticket) => {
    if (!read || historyBusy.current) return;
    historyBusy.current = true;
    const fp = fingerprint(s);
    try {
      lastAsked.current = Date.now();
      const h = await loadHistory(read, s.id, historyRef.current, s.chainBlock);
      if (!gate.current.isCurrent(t)) return; // another programme or contract is on screen now
      historyRef.current = h;
      historyFor.current = fp;
      lagFails.current = historyLags(h, paidTotal(s), s.program.activatedCount) ? lagFails.current + 1 : 0;
      setHistory(h); setHistoryFailed(false);
    } catch {
      // Keep whatever list we already have; only report failure when there is nothing to show.
      if (gate.current.isCurrent(t) && !historyRef.current) setHistoryFailed(true);
    } finally {
      if (gate.current.isCurrent(t)) historyBusy.current = false;
    }
  }, [read]);

  const refresh = useCallback(() => {
    if (!read) return Promise.resolve();
    if (!/^\d+$/.test(idText)) { setError({ message: "A programme ID is a whole number.", notFound: true }); return Promise.resolve(); }
    const programId = parseId(idText, U256_MAX);
    if (programId === undefined) { setError({ message: "No programme has this ID.", notFound: true }); return Promise.resolve(); } // beyond uint256: cannot exist
    return gate.current.run(async (t) => {
      setRefreshing(true);
      try {
        const s = await loadState(read, programId);
        if (!gate.current.isCurrent(t)) return;
        lastGood.current = Date.now();
        setChain(s);
        setError(undefined);
        setStale(undefined);
        const changed = !historyRef.current || historyFor.current !== fingerprint(s);
        const behind = historyLags(historyRef.current, paidTotal(s), s.program.activatedCount);
        const retryBehind = behind && (lagFails.current < 3 || Date.now() - lastAsked.current > 120_000);
        if (changed || retryBehind) void refreshHistory(s, t);
      } catch (e) {
        if (!gate.current.isCurrent(t)) return;
        const text = String((e as Error).message ?? e);
        const notFound = /UnknownProgram/.test(text);
        const message = notFound ? "No programme has this ID." : "The QIE RPC did not answer. The chain is fine; this is a connection problem.";
        if (!notFound && lastGood.current !== undefined) setStale({ since: lastGood.current, message }); // keep the last good read, labelled
        else setError({ notFound, message });
      } finally {
        if (gate.current.isCurrent(t)) setRefreshing(false);
      }
    });
  }, [read, idText, refreshHistory]);

  useEffect(() => {
    // A different programme (or client, or contract) starts from nothing: never show one programme's state or history on another.
    gate.current.reset(`${read?.address ?? "none"}:${idText}`);
    historyRef.current = undefined;
    historyFor.current = undefined;
    historyBusy.current = false;
    lastGood.current = undefined;
    lagFails.current = 0;
    lastAsked.current = 0;
    setChain(undefined);
    setHistory(undefined);
    setHistoryFailed(false);
    setError(undefined);
    setStale(undefined);
    setRefreshing(false);
    const g = gate.current;
    if (!read) return () => g.close();
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 20000);
    return () => { g.close(); clearInterval(t); };
  }, [read, idText, refresh]);

  const view = useMemo(() => (chain ? buildView(chain, history, historyFailed) : undefined), [chain, history, historyFailed]);

  const state: ProgramState = !read ? { status: "unconfigured" }
    : view ? { status: "ready", view, stale }
    : error ? { status: "error", message: error.message, notFound: error.notFound }
    : { status: "loading" };
  return { ...state, refresh, refreshing };
}
