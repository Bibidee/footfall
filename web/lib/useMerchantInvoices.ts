"use client";
import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useWallet } from "./wallet";
import type { InvoiceRow } from "./data";
import { LIMITS, loadMerchantInvoiceIds } from "./history";

export type MerchantInvoices = {
  status: "idle" | "loading" | "ready" | "error";
  /** Newest first, at most LIMITS.merchantInvoices. */
  rows: InvoiceRow[];
  /** How many invoices this wallet has created in the programme (as far as the index could tell). */
  total: number;
  complete: boolean;
};

/**
 * A merchant's own invoices. Ids come from an indexed query on the merchant's address (never from the
 * programme-wide invoice count), only the newest LIMITS.merchantInvoices are read, and ids are looked up again only when
 * the programme's invoice count changes. `pinned` is an invoice the page has just created, shown even if the index
 * has not caught up. `tick` re-reads statuses (paid or not) when the page's state refreshes.
 */
export function useMerchantInvoices(
  programId: string, merchant: Address | undefined, invoiceCount: number | undefined, pinned: bigint | undefined, tick: number | undefined,
): MerchantInvoices {
  const { read } = useWallet();
  const [state, setState] = useState<MerchantInvoices>({ status: "idle", rows: [], total: 0, complete: true });
  const known = useRef<{ key: string; count: number | undefined; ids: bigint[]; total: number; complete: boolean } | undefined>(undefined);

  useEffect(() => {
    if (!read || !merchant || invoiceCount === undefined || !/^\d+$/.test(programId)) {
      setState({ status: "idle", rows: [], total: 0, complete: true });
      return;
    }
    let live = true;
    const key = `${programId}:${merchant.toLowerCase()}`;
    (async () => {
      setState((s) => (s.status === "ready" ? s : { ...s, status: "loading" }));
      try {
        let k = known.current?.key === key ? known.current : undefined;
        if (!k || k.count !== invoiceCount) {
          const found = await loadMerchantInvoiceIds(read, BigInt(programId), merchant);
          k = { key, count: invoiceCount, ...found };
          known.current = k;
        }
        const ids = [...new Set([...k.ids, ...(pinned !== undefined ? [pinned] : [])])].sort((a, b) => (a < b ? -1 : 1)).slice(-LIMITS.merchantInvoices);
        const rows = await Promise.all(ids.map(async (id) => ({ id, ...(await read.getInvoice(BigInt(programId), id)) }) as InvoiceRow));
        if (live) setState({ status: "ready", rows: rows.sort((a, b) => (a.id < b.id ? 1 : -1)), total: Math.max(k.total, ids.length), complete: k.complete });
      } catch {
        if (live) setState((s) => (s.status === "ready" ? s : { ...s, status: "error" }));
      }
    })();
    return () => { live = false; };
  }, [read, programId, merchant, invoiceCount, pinned, tick]);

  return state;
}
