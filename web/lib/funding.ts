import type { Address, Hash } from "viem";

/**
 * Directly observable QUSDC funding relationships between a programme's payers and the people around it, from the explorer's token-transfer
 * index. One hop only, bounded in every direction, and qualified in every sentence it produces.
 *
 * What it can say: "this address sent QUSDC to this payer before the payer's first qualifying payment, in this transaction", and "these
 * payers all received QUSDC from the same address". What it cannot say: that anyone owns or controls anyone else. A faucet, an exchange or a
 * generous friend funds many unrelated wallets. There is no multi-hop tracing, no clustering and no inference about who anyone is.
 *
 * Bounds (the explorer is asked at most `maxPayers` questions, `concurrency` at a time, each for at most `perPayerLimit` transfers, oldest
 * first): when a payer has more transfers than that before its first payment in the programme, the answer for that payer is marked truncated.
 */

export type Transfer = { hash: Hash; from: Address; to: Address; value: bigint; at: number };

export type FundingRelation =
  | { kind: "participant-funded-payer"; payer: Address; source: Address; role: "funder" | "builder" | "enrolled merchant"; transfers: Transfer[] }
  | { kind: "shared-source"; source: Address; payers: Address[]; transfers: Transfer[] };

export type FundingResult = {
  status: "ready" | "partial" | "unavailable" | "off";
  /** Payers asked about, payers that exist, and payers whose answer is complete within the bounds. */
  asked: number; of: number; complete: number;
  relations: FundingRelation[];
  /** Plain-language limits of this particular result. */
  notes: string[];
};

export const FUNDING_LIMITS = { maxPayers: 20, perPayerLimit: 50, concurrency: 3, timeoutMs: 10_000 } as const;

export type FundingInput = {
  apiUrl: string | undefined;
  token: Address;
  /** Payers with the chain time of each one's first qualifying payment in this programme. */
  payers: { payer: Address; firstPaymentAt: number }[];
  funder: Address; builder: Address; merchants: readonly Address[];
  fetchImpl?: typeof fetch;
};

const HEX = /^0x[0-9a-fA-F]{40}$/;
const ZERO = "0x0000000000000000000000000000000000000000";

/** Reads one explorer answer into transfers to `payer`, oldest first. Anything malformed is dropped, never guessed at. */
export function parseTransfers(body: unknown, payer: string, token: string): Transfer[] {
  const rows = (body as { result?: unknown })?.result;
  if (!Array.isArray(rows)) return [];
  const out: Transfer[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const from = String(r.from ?? ""), to = String(r.to ?? ""), hash = String(r.hash ?? ""), contract = String(r.contractAddress ?? "");
    if (!HEX.test(from) || !HEX.test(to) || !/^0x[0-9a-fA-F]{64}$/.test(hash)) continue;
    if (to.toLowerCase() !== payer.toLowerCase() || contract.toLowerCase() !== token.toLowerCase()) continue;
    if (!/^\d+$/.test(String(r.value ?? "")) || !/^\d+$/.test(String(r.timeStamp ?? ""))) continue;
    out.push({ hash: hash as Hash, from: from as Address, to: to as Address, value: BigInt(String(r.value)), at: Number(r.timeStamp) });
  }
  return out.sort((a, b) => a.at - b.at || (a.hash < b.hash ? -1 : 1));
}

async function transfersTo(input: FundingInput, payer: Address): Promise<{ transfers: Transfer[]; truncated: boolean } | undefined> {
  const f = input.fetchImpl ?? fetch;
  const url = `${input.apiUrl}?module=account&action=tokentx&address=${payer}&contractaddress=${input.token}&page=1&offset=${FUNDING_LIMITS.perPayerLimit}&sort=asc`;
  try {
    const res = await f(url, { signal: AbortSignal.timeout(FUNDING_LIMITS.timeoutMs) });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { result?: unknown[] };
    const returned = Array.isArray(body.result) ? body.result.length : 0;
    const transfers = parseTransfers(body, payer, input.token);
    // Oldest first: the answer is complete for "before the first payment" when the index returned fewer than the limit, or reached past that time.
    const rawLast = Array.isArray(body.result) && returned > 0 ? Number((body.result[returned - 1] as { timeStamp?: string }).timeStamp) : 0;
    const first = input.payers.find((p) => p.payer.toLowerCase() === payer.toLowerCase())?.firstPaymentAt ?? 0;
    return { transfers, truncated: returned >= FUNDING_LIMITS.perPayerLimit && !(rawLast > first) };
  } catch {
    return undefined;
  }
}

/** Runs the questions a few at a time. */
async function pooled<T, R>(items: T[], size: number, job: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await job(items[i]); }
  }));
  return out;
}

export async function loadFundingRelations(input: FundingInput): Promise<FundingResult> {
  const notes = [
    "Only QUSDC transfers directly to a payer are looked at, one step back. A transfer between two addresses does not show that the same person controls both.",
    "A source that funds several payers can be a faucet, an exchange or a shared friend. It is shown as a fact about the transfers, not as a finding about anyone.",
  ];
  if (!input.apiUrl) return { status: "off", asked: 0, of: input.payers.length, complete: 0, relations: [], notes: [...notes, "No explorer index is configured for this deployment, so funding relationships cannot be looked up."] };
  const targets = input.payers.slice(0, FUNDING_LIMITS.maxPayers);
  if (input.payers.length > targets.length) notes.push(`Only the ${targets.length} payers with the most qualifying payments were looked up, of ${input.payers.length}.`);
  const answers = await pooled(targets, FUNDING_LIMITS.concurrency, async (p) => ({ p, a: await transfersTo(input, p.payer) }));
  const failed = answers.filter((x) => !x.a).length;
  if (failed === targets.length && targets.length > 0) return { status: "unavailable", asked: targets.length, of: input.payers.length, complete: 0, relations: [], notes: [...notes, "The explorer's token-transfer index did not answer, so no relationship could be checked. This says nothing about the payers."] };
  if (failed) notes.push(`The explorer did not answer for ${failed} of ${targets.length} payers.`);
  const truncated = answers.filter((x) => x.a?.truncated).length;
  if (truncated) notes.push(`${truncated} payer${truncated === 1 ? " has" : "s have"} more transfers before the first payment than the ${FUNDING_LIMITS.perPayerLimit} that were read, so earlier funding may not be shown.`);

  const known = new Map<string, "funder" | "builder" | "enrolled merchant">();
  known.set(input.funder.toLowerCase(), "funder");
  known.set(input.builder.toLowerCase(), "builder");
  for (const m of input.merchants) known.set(m.toLowerCase(), "enrolled merchant");

  const relations: FundingRelation[] = [];
  const bySource = new Map<string, { payers: Set<string>; payerAddrs: Address[]; transfers: Transfer[]; source: Address }>();
  for (const { p, a } of answers) {
    if (!a) continue;
    for (const t of a.transfers) {
      if (t.at > p.firstPaymentAt) continue;                    // only funding that came before the payer's first qualifying payment here
      if (t.from.toLowerCase() === ZERO || t.from.toLowerCase() === input.token.toLowerCase()) continue; // minting is not a relationship
      const role = known.get(t.from.toLowerCase());
      if (role) {
        const have = relations.find((r) => r.kind === "participant-funded-payer" && r.payer.toLowerCase() === p.payer.toLowerCase() && r.source.toLowerCase() === t.from.toLowerCase()) as Extract<FundingRelation, { kind: "participant-funded-payer" }> | undefined;
        if (have) have.transfers.push(t); else relations.push({ kind: "participant-funded-payer", payer: p.payer, source: t.from, role, transfers: [t] });
      }
      const g = bySource.get(t.from.toLowerCase()) ?? { payers: new Set<string>(), payerAddrs: [], transfers: [], source: t.from };
      if (!g.payers.has(p.payer.toLowerCase())) { g.payers.add(p.payer.toLowerCase()); g.payerAddrs.push(p.payer); }
      g.transfers.push(t);
      bySource.set(t.from.toLowerCase(), g);
    }
  }
  for (const g of bySource.values()) if (g.payers.size >= 2) relations.push({ kind: "shared-source", source: g.source, payers: g.payerAddrs, transfers: g.transfers });
  relations.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "participant-funded-payer" ? -1 : 1) || ((a.kind === "shared-source" ? b.kind === "shared-source" ? b.payers.length - a.payers.length : 0 : 0)) || String(a.kind === "shared-source" ? a.source : a.payer).localeCompare(String(b.kind === "shared-source" ? b.source : b.payer)));
  return { status: failed || truncated ? "partial" : "ready", asked: targets.length, of: input.payers.length, complete: targets.length - failed - truncated, relations, notes };
}
