/**
 * A transaction hash is public, so remembering one across a reload is safe and useful: if the page is closed between "sent" and
 * "confirmed", the person comes back to the hash, not to a form that invites them to send the money again.
 *
 * Only a hash, a label and a time are kept. Nothing secret, nothing about the amount. A record is scoped to one chain, one contract, one
 * account and one operation, so another wallet, network or action never sees it, and it expires after a week.
 */
export type StoredTx = { hash: `0x${string}`; label: string; at: number };
export type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIX = "footfall:tx:v1:";
export const TX_RECORD_TTL_MS = 7 * 24 * 3600 * 1000;

export const txRecordKey = (chainId: number, contract: string, account: string, operation: string) =>
  `${PREFIX}${chainId}:${contract.toLowerCase()}:${account.toLowerCase()}:${operation}`;

export function saveTx(store: KV | undefined, key: string, rec: StoredTx): void {
  try { store?.setItem(key, JSON.stringify(rec)); } catch { /* storage may be blocked: the page still works, it just cannot remember */ }
}

export function loadTx(store: KV | undefined, key: string, now = Date.now()): StoredTx | undefined {
  try {
    const raw = store?.getItem(key);
    if (!raw) return undefined;
    const r = JSON.parse(raw) as Partial<StoredTx>;
    if (typeof r.hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(r.hash) || typeof r.label !== "string" || typeof r.at !== "number") { store?.removeItem(key); return undefined; }
    if (now - r.at > TX_RECORD_TTL_MS || r.at > now + 3600_000) { store?.removeItem(key); return undefined; }
    return { hash: r.hash as `0x${string}`, label: r.label.slice(0, 80), at: r.at };
  } catch { return undefined; }
}

export function clearTx(store: KV | undefined, key: string): void {
  try { store?.removeItem(key); } catch { /* nothing to do */ }
}

export const browserStore = (): KV | undefined => { try { return typeof window === "undefined" ? undefined : window.localStorage; } catch { return undefined; } };
