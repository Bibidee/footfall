"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { DISCOVERY, loadRoster, loadSummary, pageIds, pooled, type ProgrammeSummary } from "./discovery";
import { footfallAbi } from "../../helper";
import { chain, RPC_URLS } from "./config";
import { endpointsFor, type Agreement, type SourceReport } from "./rpc";
import { readSolvencyChecked, type Solvency } from "./solvency";
import { useWallet } from "./wallet";

export type Discovery =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      /** Programmes on the contract (`programCount`). */
      total: number;
      /** Newest first. */
      items: ProgrammeSummary[];
      /** Programmes in the scanned range whose read failed. They are not in `items`. */
      failed: number;
      /** The lowest id the scan is allowed to reach (everything below it is never scanned). */
      floor: number;
      /** True only when every programme from id 1 to `total` was read successfully. */
      complete: boolean;
      hasMore: boolean;
      loadingMore: boolean;
      /** Chain time when the page was read. */
      now: number;
    };

/**
 * Programmes, newest first, one bounded page at a time (see lib/discovery.ts). With an account it also reads the rosters of the
 * programmes it has loaded, so a wallet's merchant role can be found; `rosters` says which rosters are known.
 */
export function useDiscovery(account?: string): Discovery & {
  rosters: Map<string, readonly Address[]>; rostersPending: number; loadMore: () => void; refresh: () => void; refreshing: boolean;
} {
  const { read } = useWallet();
  const [state, setState] = useState<Discovery>({ status: "loading" });
  const [rosters, setRosters] = useState<Map<string, readonly Address[]>>(new Map());
  const [rostersPending, setRostersPending] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  const busy = useRef(false);
  const loaded = useRef(0);

  const loadPage = useCallback(async (reset: boolean) => {
    if (!read || busy.current) return;
    busy.current = true;
    try {
      if (reset) { setRefreshing(true); loaded.current = 0; }
      const [count, block] = await Promise.all([
        read.publicClient.readContract({ address: read.address, abi: footfallAbi, functionName: "programCount" }) as Promise<bigint>,
        read.publicClient.getBlock(),
      ]);
      const total = Number(count);
      const now = Number(block.timestamp);
      const { ids, floor, done } = pageIds(total, loaded.current);
      if (!reset) setState((s) => (s.status === "ready" ? { ...s, loadingMore: true } : s));
      const got = await pooled(ids, DISCOVERY.concurrency, (id) => loadSummary(read, id, now));
      if (!alive.current) return;
      const fresh = got.filter((x): x is ProgrammeSummary => !!x);
      const failedNow = got.length - fresh.length;
      loaded.current += ids.length;
      setState((prev) => {
        const old = prev.status === "ready" && !reset ? prev : undefined;
        const items = [...(old?.items ?? []), ...fresh];
        const failed = (old?.failed ?? 0) + failedNow;
        return { status: "ready", total, items, failed, floor, complete: done && floor === 1 && failed === 0, hasMore: !done, loadingMore: false, now };
      });
    } catch (e) {
      if (alive.current) setState((prev) => (prev.status === "ready" ? { ...prev, loadingMore: false } : { status: "error", message: "The QIE RPC did not answer. The chain is fine; this is a connection problem." }));
    } finally {
      busy.current = false;
      if (alive.current) setRefreshing(false);
    }
  }, [read]);

  useEffect(() => {
    alive.current = true;
    loaded.current = 0;
    setState(read ? { status: "loading" } : { status: "unconfigured" });
    if (read) void loadPage(true);
    return () => { alive.current = false; };
  }, [read, loadPage]);

  // Rosters of the loaded programmes, only when a wallet is connected (they are what a merchant role is read from).
  const items = state.status === "ready" ? state.items : undefined;
  useEffect(() => {
    if (!read || !account || !items) return;
    const missing = items.filter((s) => !rosters.has(s.id.toString()));
    if (missing.length === 0) return;
    let live = true;
    setRostersPending(missing.length);
    void pooled(missing, DISCOVERY.concurrency, async (s) => [s.id.toString(), await loadRoster(read, s.id)] as const).then((res) => {
      if (!live) return;
      setRosters((prev) => { const next = new Map(prev); for (const r of res) if (r) next.set(r[0], r[1]); return next; });
      setRostersPending(0);
    });
    return () => { live = false; };
  }, [read, account, items, rosters]);

  return { ...state, rosters, rostersPending, loadMore: () => void loadPage(false), refresh: () => void loadPage(true), refreshing };
}

export type SolvencyState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "disagree"; note: string; sources: SourceReport[] }
  | { status: "ready"; data: Solvency; agreement: Agreement; note: string; sources: SourceReport[] };

let solvencyNodes: ReturnType<typeof endpointsFor>["raw"] | undefined;

/** The escrow's holdings against its recorded obligations, re-read every minute while the tab is visible. */
export function useSolvency(intervalMs = 60_000): SolvencyState & { refresh: () => void; refreshing: boolean } {
  const { read } = useWallet();
  const [state, setState] = useState<SolvencyState>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    if (!read) return;
    setRefreshing(true);
    try {
      solvencyNodes ??= endpointsFor(RPC_URLS, chain).raw;
      const r = await readSolvencyChecked(read.address, solvencyNodes, chain);
      if (!alive.current) return;
      if (r.solvency) setState({ status: "ready", data: r.solvency, agreement: r.agreement, note: r.note, sources: r.sources });
      else if (r.agreement === "disagree") setState({ status: "disagree", note: r.note, sources: r.sources });
      else setState((p) => (p.status === "ready" ? p : { status: "error", message: "No QIE node could answer at one block, so the escrow could not be checked. This says nothing about the escrow itself." }));
    } catch {
      if (alive.current) setState((p) => (p.status === "ready" ? p : { status: "error", message: "The QIE RPC did not answer, so the escrow could not be checked. This says nothing about the escrow itself." }));
    } finally {
      if (alive.current) setRefreshing(false);
    }
  }, [read]);
  useEffect(() => {
    alive.current = true;
    setState(read ? { status: "loading" } : { status: "unconfigured" });
    if (!read) return;
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, intervalMs);
    return () => { alive.current = false; clearInterval(t); };
  }, [read, refresh, intervalMs]);
  return { ...state, refresh: () => void refresh(), refreshing };
}
