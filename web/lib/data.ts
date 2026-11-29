import type { Address, Hash, Hex } from "viem";
import type { Footfall } from "../../helper";
import { LIMITS, type EventRow, type History } from "./history";

export type { EventRow } from "./history";
export type Program = Awaited<ReturnType<Footfall["getProgram"]>>;
export type MerchantRow = {
  address: Address; enrolled: boolean; activated: boolean;
  firstPaidAt: bigint; activatedAt: bigint; firstInvoiceId: bigint; activationInvoiceId: bigint; paidCount: number;
};
export type InvoiceRow = {
  id: bigint; merchant: Address; amount: bigint; paid: boolean; payer: Address; paidAt: bigint; createdAt: bigint;
  refHash: `0x${string}`; paidTx?: Hash;
};

/** One payment on a wallet's row. `role` says what it did for the policy, taken from contract state. */
export type PaymentMark = {
  invoiceId: bigint; at: number; amount: bigint; payer: Address; tx?: Hash;
  role: "first" | "activation" | "extra";
};
export type Timeline = {
  address: Address;
  activated: boolean;
  firstPaidAt?: number;
  activatedAt?: number;
  repeatEligibleAt?: number;
  /** The first and activating payments (from contract state) and up to LIMITS.extraMarksPerWallet others (from history), by time. */
  marks: PaymentMark[];
  /** Every payment the contract counted for this wallet. */
  paidCount: number;
  /** Payments beyond the first and the activating one. */
  extraCount: number;
  /** Extra payments that are not drawn (more than the cap, or history not available). */
  hiddenExtras: number;
};

export type TierIndex = 0 | 1;

export type HistoryInfo =
  | { status: "loading" }
  | { status: "ready"; source: History["source"]; complete: boolean; note?: string }
  | { status: "unavailable"; note: string };

export type ProgramView = {
  id: bigint;
  program: Program;
  roster: readonly Address[];
  merchants: MerchantRow[];
  escrow: { deposited: bigint; earned: bigint; locked: bigint; claimed: bigint; refunded: bigint; remaining: bigint };
  tiers: [number, number];
  start: number;
  end: number;
  minGap: number;
  /** Latest block timestamp at read time, and the wall clock when it was read (to keep "now" moving). */
  chainNow: number;
  /** Number of the block the chain time above was read from: the snapshot the analysis is taken at. */
  chainBlock: bigint;
  fetchedAt: number;
  /** Which block everything above was read at, and whether its hash was confirmed unchanged. */
  snapshot: Snapshot;
  timelines: Timeline[];
  /** When each tier was earned: the activation time of the Nth activated merchant (derived from contract state). */
  tierEarnedAt: [number | undefined, number | undefined];
  /** Programme events, ascending. Present only once history has loaded; see `history`. */
  events: EventRow[];
  history: HistoryInfo;
  /** A programme with a repeat interval under 24 hours is a rehearsal and must not be presented as traction. */
  rehearsal: boolean;
};

/**
 * The block every value in a ChainState was read at. Retrieval is pinned to it: the programme terms, roster, escrow, tiers, merchants and
 * invoices are all contract state *at this block*, and the events that accompany them stop at it. Consistency of the reads with one block
 * is not finality: a block can still be replaced by a reorganisation, which is why the hash is read again at the end.
 */
export type Snapshot = {
  chainId: number;
  number: bigint;
  hash: Hex;
  /** The block's own timestamp (Unix seconds). */
  timestamp: number;
  /** Wall clock (ms) when retrieval finished. */
  retrievedAt: number;
  /** True when the block was read again after the state reads and carried the same hash; false when that second read could not be made. */
  hashRechecked: boolean;
};

/** The snapshot block changed (or a node answered about a different block) while the state was being read. Never presented as evidence. */
export class SnapshotInconsistent extends Error {
  constructor(message: string) { super(message); this.name = "SnapshotInconsistent"; }
}

/** Everything the dashboard needs from contract state. Its cost depends on the roster (at most 50 wallets), not on invoices. */
export type ChainState = {
  id: bigint;
  program: Program;
  roster: readonly Address[];
  merchants: MerchantRow[];
  /** Only the invoices a ledger row needs: each wallet's first and activating payment. */
  essential: Map<bigint, InvoiceRow>;
  escrow: ProgramView["escrow"];
  tiers: [number, number];
  chainNow: number;
  chainBlock: bigint;
  fetchedAt: number;
  snapshot: Snapshot;
};

// The roster is fixed when a programme is funded, and a paid invoice never changes. Neither is read twice. Keys carry the chain and the
// contract, so two environments can never share an entry; a cached invoice is reused only by a snapshot taken at or after its payment.
const rosterCache = new Map<string, readonly Address[]>();
const paidInvoiceCache = new Map<string, InvoiceRow>();
export const clearStateCaches = () => { rosterCache.clear(); paidInvoiceCache.clear(); };
const cacheKey = (chainId: number, read: Footfall, id: bigint) => `${chainId}:${read.address.toLowerCase()}:${id}`;

export type LoadOptions = {
  /** Read at this block instead of the latest one. */
  blockNumber?: bigint;
  /** Whole attempts (each with a freshly chosen snapshot unless `blockNumber` is given). Default 3. */
  attempts?: number;
};

async function readAt(read: Footfall, id: bigint, chainId: number, blockNumber: bigint | undefined): Promise<ChainState> {
  const { publicClient } = read;
  const head = await publicClient.getBlock(blockNumber === undefined ? { blockTag: "latest" } : { blockNumber });
  if (head.number === null || !head.hash) throw new SnapshotInconsistent("The node returned a pending block, not a sealed one.");
  if (blockNumber !== undefined && head.number !== blockNumber) throw new SnapshotInconsistent(`Asked for block ${blockNumber} and the node answered with block ${head.number}.`);
  const at = { blockNumber: head.number };
  const key = cacheKey(chainId, read, id);

  const [program, roster, esc, t1, t2] = await Promise.all([
    read.getProgram(id, at), rosterCache.get(key) ?? read.getRoster(id, at), read.escrow(id, at), read.tierState(id, 1, at), read.tierState(id, 2, at),
  ]);
  rosterCache.set(key, roster);
  const merchants = await Promise.all(roster.map(async (address) => ({ address, ...(await read.getMerchant(id, address, at)) }) as MerchantRow));

  const wanted = new Set<bigint>();
  for (const m of merchants) {
    if (m.firstPaidAt > 0n) wanted.add(m.firstInvoiceId);
    if (m.activated) wanted.add(m.activationInvoiceId);
  }
  const essential = new Map<bigint, InvoiceRow>();
  await Promise.all([...wanted].map(async (iid) => {
    const ck = `${key}:${iid}`;
    const hit = paidInvoiceCache.get(ck);
    if (hit && hit.paid && hit.paidAt <= head.timestamp) { essential.set(iid, hit); return; }
    const row = { id: iid, ...(await read.getInvoice(id, iid, at)) } as InvoiceRow;
    if (row.paid) paidInvoiceCache.set(ck, row);
    essential.set(iid, row);
  }));

  // The block must still be the same block. If the second read cannot be made the snapshot is kept but says so; if it answers differently the whole read is discarded.
  let hashRechecked = false;
  try {
    const again = await publicClient.getBlock({ blockNumber: head.number });
    if (again.hash !== head.hash) throw new SnapshotInconsistent(`Block ${head.number} changed from ${head.hash} to ${again.hash} while the programme was being read.`);
    hashRechecked = true;
  } catch (e) {
    if (e instanceof SnapshotInconsistent) throw e;
  }

  return {
    id, program, roster, merchants, essential,
    escrow: { deposited: esc[0], earned: esc[1], locked: esc[2], claimed: esc[3], refunded: esc[4], remaining: esc[5] },
    tiers: [t1, t2],
    chainNow: Number(head.timestamp), chainBlock: head.number, fetchedAt: Date.now(),
    snapshot: { chainId, number: head.number, hash: head.hash, timestamp: Number(head.timestamp), retrievedAt: Date.now(), hashRechecked },
  };
}

/**
 * Reads the programme from contract state at ONE block. The block is chosen first (the latest, or `blockNumber`), and every read after
 * it names that block, so a payment, activation or claim that lands while the page is loading cannot put two blocks' worth of state side
 * by side. Reads per refresh: 5 fixed, one per roster wallet, and one per invoice that is not cached and is some wallet's first or
 * activating payment. Created-but-unpaid invoices are never read, so an enrolled merchant creating thousands of invoices cannot slow it.
 *
 * Failure is never papered over: a read that fails is retried against a freshly chosen snapshot a bounded number of times and then
 * thrown. Nothing is substituted from another block, from another node's different answer, or from the cache.
 */
export async function loadState(read: Footfall, id: bigint, opts: LoadOptions = {}): Promise<ChainState> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const chainId = read.publicClient.chain?.id ?? (await read.publicClient.getChainId());
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await readAt(read, id, chainId, opts.blockNumber);
    } catch (e) {
      if (/UnknownProgram/.test(String((e as Error)?.message ?? e))) throw e; // a fact about the chain, not a fault: do not retry
      last = e;
    }
  }
  throw last;
}

/** Payments the contract has counted across all wallets: what a complete event list must also contain. */
export const paidTotal = (s: ChainState) => s.merchants.reduce((n, m) => n + Number(m.paidCount), 0);

/** Changes whenever something an event could describe changes; used to decide when history needs re-reading. */
export const fingerprint = (s: ChainState) =>
  [paidTotal(s), s.program.activatedCount, s.tiers.join(","), s.escrow.claimed, s.escrow.refunded].join(":");

const UNAVAILABLE = "The activity list could not be loaded because neither the explorer index nor the RPC log query answered. Balances, tiers and each wallet's first and activating payments are read from the contract and are complete.";

/** Combines contract state with (optional) history into what the pages draw. Pure; no network. */
export function buildView(s: ChainState, h?: History, historyFailed = false): ProgramView {
  const { program, merchants, essential } = s;
  const minGap = Number(program.terms.minGap);
  // History is for the same snapshot or an earlier one; anything after the state's block is dropped so the two can never disagree about the future.
  const events = (h?.events ?? []).filter((e) => e.block <= s.chainBlock);

  const paidByInvoice = new Map<bigint, EventRow>();
  const paidByMerchant = new Map<string, EventRow[]>();
  for (const e of events) {
    if (e.name !== "InvoicePaid") continue;
    paidByInvoice.set(e.args.invoiceId as bigint, e);
    const k = (e.args.merchant as string).toLowerCase();
    const list = paidByMerchant.get(k);
    if (list) list.push(e); else paidByMerchant.set(k, [e]);
  }

  const timelines: Timeline[] = merchants.map((m) => {
    const marks: PaymentMark[] = [];
    const addEssential = (invoiceId: bigint, role: "first" | "activation") => {
      const inv = essential.get(invoiceId);
      if (inv) marks.push({ invoiceId, at: Number(inv.paidAt), amount: inv.amount, payer: inv.payer, tx: paidByInvoice.get(invoiceId)?.tx, role });
    };
    if (m.firstPaidAt > 0n) addEssential(m.firstInvoiceId, "first");
    if (m.activated) addEssential(m.activationInvoiceId, "activation");

    const have = new Set(marks.map((x) => x.invoiceId));
    const drawable = (paidByMerchant.get(m.address.toLowerCase()) ?? []).filter((e) => !have.has(e.args.invoiceId as bigint) && e.time !== undefined);
    const shown = drawable.slice(-LIMITS.extraMarksPerWallet);
    for (const e of shown) {
      marks.push({ invoiceId: e.args.invoiceId as bigint, at: e.time as number, amount: e.args.amount as bigint, payer: e.args.payer as Address, tx: e.tx, role: "extra" });
    }
    marks.sort((a, b) => a.at - b.at || Number(a.invoiceId - b.invoiceId));

    const paidCount = Number(m.paidCount);
    const extraCount = Math.max(0, paidCount - (m.firstPaidAt > 0n ? 1 : 0) - (m.activated ? 1 : 0));
    const first = m.firstPaidAt > 0n ? Number(m.firstPaidAt) : undefined;
    return {
      address: m.address,
      activated: m.activated,
      firstPaidAt: first,
      activatedAt: m.activated ? Number(m.activatedAt) : undefined,
      repeatEligibleAt: first !== undefined ? first + minGap : undefined,
      marks, paidCount, extraCount,
      hiddenExtras: Math.max(0, extraCount - shown.length),
    };
  });

  const activations = timelines.filter((t) => t.activatedAt !== undefined).map((t) => t.activatedAt as number).sort((a, b) => a - b);
  const earnedAt = (threshold: number) => (activations.length >= threshold ? activations[threshold - 1] : undefined);

  return {
    id: s.id, program, roster: s.roster, merchants,
    escrow: s.escrow, tiers: s.tiers,
    start: Number(program.terms.start), end: Number(program.terms.end), minGap,
    chainNow: s.chainNow, chainBlock: s.chainBlock, fetchedAt: s.fetchedAt, snapshot: s.snapshot,
    timelines,
    tierEarnedAt: [earnedAt(program.terms.threshold1), earnedAt(program.terms.threshold2)],
    events,
    history: h ? { status: "ready", source: h.source, complete: h.complete, note: h.note } : historyFailed ? { status: "unavailable", note: UNAVAILABLE } : { status: "loading" },
    rehearsal: minGap < 86400,
  };
}

/** Current chain time estimate: the last block time plus the wall-clock time elapsed since it was read. */
export const chainNowOf = (v: ProgramView, wallNow = Date.now()) => v.chainNow + Math.max(0, Math.floor((wallNow - v.fetchedAt) / 1000));
