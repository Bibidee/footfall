import type { Address, Hex } from "viem";
import type { Footfall } from "../../helper";

/**
 * Finding programmes without knowing an id, and which of them concern a wallet.
 *
 * The contract has no index of programmes by participant: `ProgramCreated` carries only the id and the policy hash. What it does
 * have is `programCount` and one read per programme, so discovery walks ids from the newest down in pages. Everything here is
 * bounded: a page is `pageSize` programmes, at most `maxScan` programmes are ever scanned, reads run `concurrency` at a time, and
 * the result always says how much of the contract it covered. An incomplete scan is never presented as a complete portfolio.
 */
export const DISCOVERY = { pageSize: 20, maxScan: 200, concurrency: 6, liveTtlMs: 30_000 } as const;

export type TierStateCode = 0 | 1 | 2 | 3; // unmet, earned, claimed, refunded (helper TierState)

export type ProgrammeSummary = {
  id: bigint;
  funder: Address; beneficiary: Address;
  start: number; end: number; minGap: number; minAmount: bigint;
  rosterSize: number; activatedCount: number; invoiceCount: bigint;
  threshold1: number; amount1: bigint; threshold2: number; amount2: bigint;
  deposited: bigint; earned: bigint; locked: bigint; claimed: bigint; refunded: bigint;
  tiers: [TierStateCode, TierStateCode];
  policyHash: Hex;
};

export type Status = "upcoming" | "active" | "concluded";
export type Role = "funder" | "beneficiary" | "merchant";

export const statusOf = (s: Pick<ProgrammeSummary, "start" | "end">, now: number): Status => (now < s.start ? "upcoming" : now >= s.end ? "concluded" : "active");

/** A concluded programme with nothing left to claim or refund: its state can never change again. */
export const isSettled = (s: Pick<ProgrammeSummary, "end" | "tiers">, now: number) => now >= s.end && s.tiers.every((t) => t === 2 || t === 3);

/** The reward amounts that something can still be done with. Anyone may trigger either action; the money only ever goes to the fixed builder or funder. */
export function outstanding(s: ProgrammeSummary, now: number) {
  const amounts = [s.amount1, s.amount2] as const;
  const claimable: { tier: 1 | 2; amount: bigint }[] = [];
  const refundable: { tier: 1 | 2; amount: bigint }[] = [];
  ([0, 1] as const).forEach((i) => {
    const tier = (i + 1) as 1 | 2;
    if (s.tiers[i] === 1) claimable.push({ tier, amount: amounts[i] });
    else if (s.tiers[i] === 0 && now >= s.end) refundable.push({ tier, amount: amounts[i] });
  });
  return { claimable, refundable };
}

/** Roles of a wallet in a programme. A merchant role needs the roster, so it is only known when the roster was read. */
export function rolesOf(s: ProgrammeSummary, account: string | undefined, roster?: readonly Address[]): Role[] {
  if (!account) return [];
  const a = account.toLowerCase();
  const out: Role[] = [];
  if (s.funder.toLowerCase() === a) out.push("funder");
  if (s.beneficiary.toLowerCase() === a) out.push("beneficiary");
  if (roster?.some((r) => r.toLowerCase() === a)) out.push("merchant");
  return out;
}

const summaryCache = new Map<string, { at: number; value: ProgrammeSummary; final: boolean }>();
const rosterCache = new Map<string, Promise<readonly Address[]>>();

/** Reads at most `limit` jobs at a time. A job that throws yields undefined, so one bad read cannot hide the rest. */
export async function pooled<T, R>(items: readonly T[], limit: number, job: (item: T) => Promise<R>): Promise<(R | undefined)[]> {
  const out: (R | undefined)[] = new Array(items.length).fill(undefined);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await job(items[i]); } catch { out[i] = undefined; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** One programme's summary: four reads (terms and counts, escrow, both tier states). Settled programmes are cached for good, live ones for 30 s. */
export async function loadSummary(read: Footfall, id: bigint, now: number): Promise<ProgrammeSummary> {
  const key = `${read.address}:${id}`;
  const hit = summaryCache.get(key);
  if (hit && (hit.final || Date.now() - hit.at < DISCOVERY.liveTtlMs)) return hit.value;
  const [p, e, t1, t2] = await Promise.all([read.getProgram(id), read.escrow(id), read.tierState(id, 1), read.tierState(id, 2)]);
  const t = p.terms;
  const value: ProgrammeSummary = {
    id,
    funder: t.funder, beneficiary: t.beneficiary,
    start: Number(t.start), end: Number(t.end), minGap: Number(t.minGap), minAmount: t.minAmount,
    rosterSize: Number(p.rosterSize), activatedCount: Number(p.activatedCount), invoiceCount: BigInt(p.invoiceCount),
    threshold1: Number(t.threshold1), amount1: t.amount1, threshold2: Number(t.threshold2), amount2: t.amount2,
    deposited: e[0], earned: e[1], locked: e[2], claimed: e[3], refunded: e[4],
    tiers: [t1 as TierStateCode, t2 as TierStateCode],
    policyHash: p.policyHash,
  };
  summaryCache.set(key, { at: Date.now(), value, final: isSettled(value, now) });
  return value;
}

/** A roster never changes after funding, so it is read once per programme. */
export function loadRoster(read: Footfall, id: bigint): Promise<readonly Address[]> {
  const key = `${read.address}:${id}`;
  let hit = rosterCache.get(key);
  if (!hit) {
    hit = Promise.resolve(read.getRoster(id)).catch((e) => { rosterCache.delete(key); throw e; });
    rosterCache.set(key, hit);
  }
  return hit;
}

/** The ids of one page, newest first, and how far down the scan may go. */
export function pageIds(total: number, loaded: number, pageSize: number = DISCOVERY.pageSize, maxScan: number = DISCOVERY.maxScan) {
  const floor = Math.max(1, total - maxScan + 1); // the lowest id the scan is allowed to reach
  const first = total - loaded; // the next id to read
  const ids: bigint[] = [];
  for (let id = first; id >= floor && ids.length < pageSize; id--) ids.push(BigInt(id));
  return { ids, floor, done: first - ids.length < floor };
}

export const clearDiscoveryCache = () => { summaryCache.clear(); rosterCache.clear(); };

/** Does a programme match what was typed? A number matches an id; anything else is looked for in the funder and builder addresses. */
export function matches(s: ProgrammeSummary, q: string): boolean {
  const t = q.trim().toLowerCase().replace(/^#/, "");
  if (!t) return true;
  if (/^\d+$/.test(t)) return s.id.toString() === t || s.id.toString().startsWith(t);
  return s.funder.toLowerCase().includes(t) || s.beneficiary.toLowerCase().includes(t);
}
