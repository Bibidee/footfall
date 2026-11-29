/**
 * Event history for a programme, with bounded cost.
 *
 * Contract state is the source of truth and is read from the RPC (see data.ts). Events only add what state cannot:
 * when things happened, transaction links, the payments that did not count, and the activity list.
 *
 * Why not just scan the RPC: QIE's public RPC answers eth_getLogs for at most 10,000 blocks (about 10 hours at
 * 3.6 s per block) and a 10,000-block query takes about 1.7 s. A 60-day programme is about 1.4 million blocks, so a
 * full scan would take minutes. The explorer's indexed log API answers over any range in about a second, so it is
 * used first. When it fails (or on a local chain) the RPC is queried in a fixed number of windows and the result is
 * labelled partial. Nothing here can make a page cost more than LIMITS says, however many invoices exist.
 */
import { decodeEventLog, getAbiItem, pad, toEventSelector, toHex, type Address, type Hash, type Hex } from "viem";
import { footfallAbi, MAX_LOG_RANGE, type Footfall } from "../../helper";
import { DEPLOY_BLOCK, EXPLORER_API } from "./config";

export type EventRow = { name: string; tx: Hash; block: bigint; logIndex: number; time?: number; args: Record<string, unknown> };

export type History = {
  /** Ascending by block and log index. */
  events: EventRow[];
  source: "explorer" | "rpc";
  /** False when events may be missing (explorer result cap reached, or only the newest RPC windows were read). */
  complete: boolean;
  /** Plain-language explanation when `complete` is false. */
  note?: string;
  /** Highest block the list is known to cover (re-read with an overlap on refresh, de-duplicated). */
  scannedTo: bigint;
  /** The snapshot block this list was read up to and no further: no event after it is included. Absent when read to the latest block. */
  snapshotBlock?: bigint;
};

/** Hard bounds on the work done for one programme page. */
export const LIMITS = {
  /** The explorer returns at most this many logs per request. (Overridable so tests can exercise the cap with a few events.) */
  explorerCap: Number(process.env.NEXT_PUBLIC_EXPLORER_RESULT_CAP ?? 1000),
  /** Pages walked forward when that cap is hit: at most 6,000 events per event type. */
  explorerPages: Number(process.env.NEXT_PUBLIC_EXPLORER_MAX_PAGES ?? 6),
  /** RPC fallback, first load: newest windows of 10,000 blocks (about 40 hours on QIE). */
  rpcWindows: 4,
  /** RPC fallback, refresh: windows read forward before giving up on completeness. */
  rpcCatchUpWindows: 8,
  /** Block timestamp lookups per refresh on the RPC path. */
  blockTimeLookups: 80,
  /** A merchant's own invoices shown in the console. */
  merchantInvoices: 25,
  /** Payments drawn on a wallet's row beyond its first and activating payment. */
  extraMarksPerWallet: 8,
  /** Blocks re-read on refresh so an indexer that is slightly behind cannot hide an event. */
  overlap: 300n,
} as const;

/** Events shown in the programme's activity list. InvoiceCreated is deliberately absent: it is the one event that any enrolled merchant can emit without limit. */
const FEED = ["ProgramCreated", "InvoicePaid", "MerchantActivated", "TierEarned", "Claimed", "Refunded"] as const;

const eventItem = (name: string) => {
  const item = footfallAbi.find((i) => i.type === "event" && i.name === name);
  if (!item) throw new Error(`event ${name} is not in the ABI`);
  return item;
};
const selector = (name: string): Hex => toEventSelector(eventItem(name) as never);
const uintTopic = (n: bigint): Hex => pad(toHex(n), { size: 32 });
const addressTopic = (a: Address): Hex => pad(a.toLowerCase() as Hex, { size: 32 });

type RawLog = { topics: (Hex | null)[]; data: Hex; block: bigint; logIndex: number; tx: Hash; time?: number };

function decode(raw: RawLog): EventRow | undefined {
  try {
    const topics = raw.topics.filter((t): t is Hex => !!t) as [Hex, ...Hex[]];
    const d = decodeEventLog({ abi: footfallAbi, data: raw.data, topics });
    return { name: d.eventName as string, args: (d.args ?? {}) as Record<string, unknown>, tx: raw.tx, block: raw.block, logIndex: raw.logIndex, time: raw.time };
  } catch {
    return undefined; // not an event this app knows: ignore it rather than fail the page
  }
}

const keyOf = (e: { tx: string; logIndex: number }) => `${e.tx}:${e.logIndex}`;
const byPosition = (a: EventRow, b: EventRow) => (a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1);

function merge(...lists: EventRow[][]): EventRow[] {
  const seen = new Map<string, EventRow>();
  for (const l of lists) for (const e of l) {
    const old = seen.get(keyOf(e));
    seen.set(keyOf(e), old ? { ...old, ...e, time: e.time ?? old.time } : e);
  }
  return [...seen.values()].sort(byPosition);
}

// ------------------------------------------------------------------ explorer provider

type ExplorerLog = { blockNumber: string; data: string; logIndex: string; timeStamp: string; topics: (string | null)[]; transactionHash: string };
const num = (h: string) => (!h || h === "0x" ? 0n : BigInt(h));

/**
 * One filtered query against the explorer. It returns at most 1,000 logs, oldest first, and ignores paging
 * parameters, so when the cap is hit the query is repeated from the last block seen (duplicates are removed).
 */
async function explorerQuery(topics: (Hex | undefined)[], from: bigint, address: Address, to?: bigint): Promise<{ logs: RawLog[]; capped: boolean }> {
  const out = new Map<string, RawLog>();
  let start = from;
  let capped = false;
  for (let page = 0; page < LIMITS.explorerPages; page++) {
    const qs = new URLSearchParams({ module: "logs", action: "getLogs", fromBlock: start.toString(), toBlock: to === undefined ? "latest" : to.toString(), address });
    const used: number[] = [];
    topics.forEach((t, i) => { if (t) { qs.set(`topic${i}`, t); used.push(i); } });
    for (let a = 0; a < used.length; a++) for (let b = a + 1; b < used.length; b++) qs.set(`topic${used[a]}_${used[b]}_opr`, "and");
    const res = await fetch(`${EXPLORER_API}?${qs}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`explorer answered ${res.status}`);
    const body = (await res.json()) as { message?: string; result?: unknown };
    if (!Array.isArray(body.result)) throw new Error(`explorer: ${body.message ?? "unexpected answer"}`);
    const rows = body.result as ExplorerLog[];
    let last = start;
    for (const r of rows) {
      const raw: RawLog = {
        topics: r.topics as (Hex | null)[], data: r.data as Hex, block: num(r.blockNumber), logIndex: Number(num(r.logIndex)),
        tx: r.transactionHash as Hash, time: Number(num(r.timeStamp)) || undefined,
      };
      out.set(keyOf(raw), raw);
      if (raw.block > last) last = raw.block;
    }
    if (rows.length < LIMITS.explorerCap) { capped = false; break; }
    if (last <= start) { capped = true; break; } // a single block holds the whole page: cannot advance
    start = last;
    capped = page === LIMITS.explorerPages - 1;
  }
  // The explorer is asked for `toBlock`, but its answer is checked rather than trusted: nothing after the snapshot block is kept.
  const kept = [...out.values()].filter((l) => to === undefined || l.block <= to);
  return { logs: kept, capped };
}

async function explorerHistory(read: Footfall, programId: bigint, prev?: History, to?: bigint): Promise<History> {
  const pid = uintTopic(programId);
  const from = prev ? (prev.scannedTo > LIMITS.overlap ? prev.scannedTo - LIMITS.overlap : 0n) : DEPLOY_BLOCK;
  const names = prev ? FEED.filter((n) => n !== "ProgramCreated") : FEED; // the creation event never changes
  const parts = await Promise.all(names.map((n) => explorerQuery([selector(n), pid], from, read.address, to)));
  const events = merge(prev?.events ?? [], ...parts.map((p) => p.logs.map(decode).filter((e): e is EventRow => !!e))).filter((e) => to === undefined || e.block <= to);
  const capped = parts.some((p) => p.capped);
  const scannedTo = events.reduce((m, e) => (e.block > m ? e.block : m), prev?.scannedTo ?? DEPLOY_BLOCK);
  const complete = !capped && (prev?.complete ?? true);
  return {
    events, source: "explorer", complete, scannedTo, snapshotBlock: to,
    note: complete ? undefined : `This programme has more events than the explorer returns in one answer (${LIMITS.explorerCap * LIMITS.explorerPages}), so the activity list is incomplete. Balances, tiers and each wallet's first and activating payments are read from the contract and are complete.`,
  };
}

// ------------------------------------------------------------------ RPC provider

type RpcLog = { blockNumber: Hex; data: Hex; logIndex: Hex; topics: Hex[]; transactionHash: Hash };

async function rpcQuery(read: Footfall, topics: (Hex | Hex[] | null)[], from: bigint, to: bigint): Promise<RawLog[]> {
  const rows = (await read.publicClient.request({
    method: "eth_getLogs",
    params: [{ address: read.address, fromBlock: toHex(from), toBlock: toHex(to), topics }],
  } as never)) as unknown as RpcLog[];
  return rows.map((r) => ({ topics: r.topics, data: r.data, block: BigInt(r.blockNumber), logIndex: Number(BigInt(r.logIndex)), tx: r.transactionHash }));
}

const blockTimes = new Map<bigint, number>();
async function blockTime(read: Footfall, n: bigint): Promise<number> {
  const hit = blockTimes.get(n);
  if (hit !== undefined) return hit;
  const t = Number((await read.publicClient.getBlock({ blockNumber: n })).timestamp);
  blockTimes.set(n, t);
  return t;
}

/** Timestamps for the newest distinct blocks (bounded); older events keep `time` undefined and show a block number. */
async function stamp(read: Footfall, events: EventRow[]): Promise<EventRow[]> {
  const need = [...new Set(events.filter((e) => e.time === undefined && !blockTimes.has(e.block)).map((e) => e.block))].sort((a, b) => (a < b ? 1 : -1)).slice(0, LIMITS.blockTimeLookups);
  await Promise.all(need.map((b) => blockTime(read, b).catch(() => undefined)));
  return events.map((e) => (e.time !== undefined ? e : { ...e, time: blockTimes.get(e.block) }));
}

/** Reads windows of at most MAX_LOG_RANGE blocks, newest first, stopping after `maxWindows` or at `floor`. */
async function rpcNewest(read: Footfall, topics: (Hex | Hex[] | null)[], head: bigint, floor: bigint, maxWindows: number) {
  const logs: RawLog[] = [];
  let hi = head;
  for (let w = 0; w < maxWindows && hi >= floor; w++) {
    const lo = hi - MAX_LOG_RANGE + 1n > floor ? hi - MAX_LOG_RANGE + 1n : floor;
    logs.push(...(await rpcQuery(read, topics, lo, hi)));
    hi = lo - 1n;
  }
  return { logs, reachedFloor: hi < floor };
}

async function rpcHistory(read: Footfall, programId: bigint, prev?: History, to?: bigint): Promise<History> {
  const head = to ?? (await read.publicClient.getBlockNumber({ cacheTime: 0 }));
  const topics: (Hex | Hex[] | null)[] = [FEED.filter((n) => !prev || n !== "ProgramCreated").map(selector), uintTopic(programId)];
  let logs: RawLog[];
  let complete: boolean;
  if (prev) {
    const from = prev.scannedTo > LIMITS.overlap ? prev.scannedTo - LIMITS.overlap : 0n;
    const windows = Number((head - from) / MAX_LOG_RANGE) + 1;
    if (windows <= LIMITS.rpcCatchUpWindows) {
      logs = [];
      for (let lo = from; lo <= head; lo += MAX_LOG_RANGE) logs.push(...(await rpcQuery(read, topics, lo, lo + MAX_LOG_RANGE - 1n < head ? lo + MAX_LOG_RANGE - 1n : head)));
      complete = prev.complete;
    } else {
      ({ logs } = await rpcNewest(read, topics, head, from, LIMITS.rpcWindows));
      complete = false;
    }
  } else {
    const r = await rpcNewest(read, topics, head, DEPLOY_BLOCK, LIMITS.rpcWindows);
    logs = r.logs;
    complete = r.reachedFloor;
  }
  const events = await stamp(read, merge(prev?.events ?? [], logs.map(decode).filter((e): e is EventRow => !!e)));
  return {
    events: events.filter((e) => e.block <= head), source: prev?.source ?? "rpc", complete, scannedTo: head, snapshotBlock: to,
    note: complete ? undefined : "The explorer index could not be reached, so the activity list covers only the most recent part of the chain (about 40 hours). Balances, tiers and each wallet's first and activating payments are read from the contract and are complete.",
  };
}

// ------------------------------------------------------------------ public API

/** Programme-wide history up to `toBlock` (the snapshot block of the state it accompanies; the latest block when omitted). Explorer first, bounded RPC windows if the explorer fails. Throws only if both fail. */
export async function loadHistory(read: Footfall, programId: bigint, prev?: History, toBlock?: bigint): Promise<History> {
  if (EXPLORER_API) {
    try { return await explorerHistory(read, programId, prev, toBlock); } catch { /* fall through to the RPC */ }
  }
  return rpcHistory(read, programId, prev, toBlock);
}

/** True when the list holds fewer payments or activations than contract state says exist, i.e. the indexer is behind. */
export function historyLags(h: History | undefined, paidTotal: number, activated: number): boolean {
  if (!h) return true;
  if (!h.complete) return false; // counts cannot match an incomplete list; do not refetch on every poll
  const paid = h.events.filter((e) => e.name === "InvoicePaid").length;
  const acts = h.events.filter((e) => e.name === "MerchantActivated").length;
  return paid < paidTotal || acts < activated;
}

/** A merchant's own InvoiceCreated events (indexed by merchant), newest last. `total` is how many were found. */
export async function loadMerchantInvoiceIds(read: Footfall, programId: bigint, merchant: Address): Promise<{ ids: bigint[]; total: number; complete: boolean }> {
  const name = "InvoiceCreated";
  let events: EventRow[] = [];
  let complete = true;
  let done = false;
  if (EXPLORER_API) {
    try {
      const r = await explorerQuery([selector(name), uintTopic(programId), undefined, addressTopic(merchant)], DEPLOY_BLOCK, read.address);
      events = r.logs.map(decode).filter((e): e is EventRow => !!e);
      complete = !r.capped;
      done = true;
    } catch { /* RPC below */ }
  }
  if (!done) {
    const head = await read.publicClient.getBlockNumber({ cacheTime: 0 });
    const r = await rpcNewest(read, [selector(name), uintTopic(programId), null, addressTopic(merchant)], head, DEPLOY_BLOCK, LIMITS.rpcWindows);
    events = r.logs.map(decode).filter((e): e is EventRow => !!e);
    complete = r.reachedFloor;
  }
  const ids = merge(events).map((e) => e.args.invoiceId as bigint);
  return { ids: ids.slice(-LIMITS.merchantInvoices), total: ids.length, complete };
}

/**
 * The block number of the first block whose timestamp is at or after `ts`, by interpolation search with bisection
 * every other step (block times are close to uniform, so it usually needs under ten reads, and never more than ~50).
 */
export async function firstBlockAtOrAfter(read: Footfall, ts: number): Promise<bigint> {
  let hi = await read.publicClient.getBlockNumber({ cacheTime: 0 });
  let lo = DEPLOY_BLOCK;
  let hiT = await blockTime(read, hi);
  let loT = await blockTime(read, lo);
  if (ts <= loT) return lo;
  if (ts > hiT) return hi;
  for (let i = 0; i < 60 && hi - lo > 1n; i++) {
    let guess: bigint;
    if (i % 2 === 0 && hiT > loT) guess = lo + BigInt(Math.floor(Number(hi - lo) * ((ts - loT) / (hiT - loT))));
    else guess = lo + (hi - lo) / 2n;
    if (guess <= lo) guess = lo + 1n;
    if (guess >= hi) guess = hi - 1n;
    const t = await blockTime(read, guess);
    if (t >= ts) { hi = guess; hiT = t; } else { lo = guess; loT = t; }
  }
  return hi;
}

/** The transaction that paid an invoice. Explorer first; otherwise a three-block RPC query at the block found from the invoice's own paidAt timestamp. */
export async function findPaidTx(read: Footfall, programId: bigint, invoiceId: bigint, paidAt: number): Promise<Hash | undefined> {
  const topics: (Hex | undefined)[] = [selector("InvoicePaid"), uintTopic(programId), uintTopic(invoiceId)];
  if (EXPLORER_API) {
    try {
      const r = await explorerQuery(topics, DEPLOY_BLOCK, read.address);
      if (r.logs[0]) return r.logs[0].tx;
    } catch { /* RPC below */ }
  }
  const b = await firstBlockAtOrAfter(read, paidAt);
  // Never ask past the head: QIE's RPC answers an empty list (not an error, and not a clamp) when toBlock is beyond the latest block.
  const head = await read.publicClient.getBlockNumber({ cacheTime: 0 });
  const logs = await rpcQuery(read, topics.map((t) => t ?? null), b > 1n ? b - 1n : 0n, b + 1n > head ? head : b + 1n);
  return logs[0]?.tx;
}
