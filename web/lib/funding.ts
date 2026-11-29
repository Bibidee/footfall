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

export type Transfer = { hash: Hash; from: Address; to: Address; value: bigint; at: number; /** Same second as the payer's first qualifying payment: the index shows time, not order within it, so "before" is not claimed. */ sameTime?: boolean };

export type FundingRelation =
  | { kind: "participant-funded-payer"; payer: Address; source: Address; role: "funder" | "builder" | "enrolled merchant"; transfers: Transfer[] }
  | { kind: "shared-source"; source: Address; payers: Address[]; transfers: Transfer[] };

/**
 * What happened when one payer was looked up. "Nothing found" and "could not look" are different facts and are never merged:
 *   matches       transfers to the payer were read (some may or may not be relevant; relevance is decided later)
 *   empty         the explorer answered and has no QUSDC transfer to this payer
 *   truncated     the answer filled the limit before reaching the payer's first payment, so earlier transfers may be missing
 *   unavailable   no usable answer (network error, timeout, an HTTP error status)
 *   rate-limited  the explorer said to slow down (HTTP 429, or an error body that says so)
 *   api-error     HTTP 200, but the body reports an error (status "0" with a message that is not "no records")
 *   malformed     the body was not JSON, not the expected shape, or none of its records could be read
 *   not-inspected not asked about, because the payer was beyond the bound
 */
export type PayerLookup = "matches" | "empty" | "truncated" | "unavailable" | "rate-limited" | "api-error" | "malformed" | "not-inspected";

export type FundingCoverage = {
  /** Payers in the programme with a qualifying payment. */
  payers: number;
  /** Payers the explorer was asked about (at most FUNDING_LIMITS.maxPayers). */
  asked: number;
  /** Asked about and answered usefully: matches, empty or truncated. */
  inspected: number;
  withMatches: number;
  empty: number;
  truncated: number;
  failed: { unavailable: number; rateLimited: number; apiError: number; malformed: number };
  notInspected: number;
  /** Records in answers that could not be read and were dropped. */
  droppedRecords: number;
};

export type FundingResult = {
  /** ready: every payer inspected and complete. partial: some gaps (said in `coverage`). unavailable: nothing could be inspected. off: no explorer configured. */
  status: "ready" | "partial" | "unavailable" | "off";
  /** Payers asked about, payers that exist, and payers whose answer is complete within the bounds. */
  asked: number; of: number; complete: number;
  relations: FundingRelation[];
  coverage: FundingCoverage;
  perPayer: { payer: Address; lookup: PayerLookup }[];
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
  return readTransfers(body, payer, token).transfers;
}

/** As parseTransfers, and says how many records were dropped because they could not be read. A record for another token or another recipient is not malformed, only irrelevant. */
function readTransfers(body: unknown, payer: string, token: string): { transfers: Transfer[]; dropped: number } {
  const rows = (body as { result?: unknown })?.result;
  if (!Array.isArray(rows)) return { transfers: [], dropped: 0 };
  const out: Transfer[] = [];
  let dropped = 0;
  for (const r of rows as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") { dropped++; continue; }
    const from = String(r.from ?? ""), to = String(r.to ?? ""), hash = String(r.hash ?? ""), contract = String(r.contractAddress ?? "");
    if (!HEX.test(from) || !HEX.test(to) || !/^0x[0-9a-fA-F]{64}$/.test(hash) || !/^\d+$/.test(String(r.value ?? "")) || !/^\d+$/.test(String(r.timeStamp ?? ""))) { dropped++; continue; }
    if (to.toLowerCase() !== payer.toLowerCase() || contract.toLowerCase() !== token.toLowerCase()) continue;
    out.push({ hash: hash as Hash, from: from as Address, to: to as Address, value: BigInt(String(r.value)), at: Number(r.timeStamp) });
  }
  return { transfers: out.sort((a, b) => a.at - b.at || (a.hash < b.hash ? -1 : 1)), dropped };
}

type Lookup =
  | { kind: "ok"; transfers: Transfer[]; truncated: boolean; dropped: number }
  | { kind: "failed"; why: "unavailable" | "rate-limited" | "api-error" | "malformed" };

const RATE = /rate.?limit|too many|slow down|throttl/i;
const NONE = /no (token )?(transfers?|transactions?|records?)( found)?|^ok$/i;

/**
 * Classifies one explorer answer. The index is Etherscan-style: HTTP 200 with `{status, message, result}`. A genuinely empty answer is
 * `result: []` (status "0", "No token transfers found"); an error is usually `status: "0"` with a message such as "NOTOK" and a *string*
 * in `result`. A 200 with an error in the body is therefore an error, not an empty list.
 */
export function classifyAnswer(body: unknown, payer: string, token: string, firstPaymentAt: number): Lookup {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { kind: "failed", why: "malformed" };
  const b = body as { status?: unknown; message?: unknown; result?: unknown };
  const message = typeof b.message === "string" ? b.message : "";
  if (typeof b.result === "string") return { kind: "failed", why: RATE.test(b.result) || RATE.test(message) ? "rate-limited" : "api-error" };
  if (!Array.isArray(b.result)) return { kind: "failed", why: RATE.test(message) ? "rate-limited" : (b.status === "0" || b.status === 0 || /notok|error|invalid/i.test(message)) ? "api-error" : "malformed" };
  if (b.result.length === 0) {
    // An empty list is a real answer only when the body does not also report an error.
    if ((b.status === "0" || b.status === 0) && message && !NONE.test(message)) return { kind: "failed", why: RATE.test(message) ? "rate-limited" : "api-error" };
    return { kind: "ok", transfers: [], truncated: false, dropped: 0 };
  }
  const { transfers, dropped } = readTransfers(body, payer, token);
  if (dropped === b.result.length) return { kind: "failed", why: "malformed" }; // not one record could be read
  // Oldest first: the answer is complete for "before the first payment" when the index returned fewer than the limit, or reached past that time.
  const raw = b.result as { timeStamp?: unknown }[];
  const rawLast = Number(raw[raw.length - 1]?.timeStamp);
  return { kind: "ok", transfers, dropped, truncated: raw.length >= FUNDING_LIMITS.perPayerLimit && !(rawLast > firstPaymentAt) };
}

async function lookupPayer(input: FundingInput, payer: Address): Promise<Lookup> {
  const f = input.fetchImpl ?? fetch;
  const url = `${input.apiUrl}?module=account&action=tokentx&address=${payer}&contractaddress=${input.token}&page=1&offset=${FUNDING_LIMITS.perPayerLimit}&sort=asc`;
  const first = input.payers.find((p) => p.payer.toLowerCase() === payer.toLowerCase())?.firstPaymentAt ?? 0;
  let res: Response;
  try { res = await f(url, { signal: AbortSignal.timeout(FUNDING_LIMITS.timeoutMs) }); } catch { return { kind: "failed", why: "unavailable" }; }
  if (res.status === 429) return { kind: "failed", why: "rate-limited" };
  if (!res.ok) return { kind: "failed", why: "unavailable" };
  let body: unknown;
  try { body = await res.json(); } catch { return { kind: "failed", why: "malformed" }; }
  return classifyAnswer(body, payer, input.token, first);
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

const EMPTY_COVERAGE = (payers: number): FundingCoverage => ({ payers, asked: 0, inspected: 0, withMatches: 0, empty: 0, truncated: 0, failed: { unavailable: 0, rateLimited: 0, apiError: 0, malformed: 0 }, notInspected: payers, droppedRecords: 0 });

export async function loadFundingRelations(input: FundingInput): Promise<FundingResult> {
  const notes = [
    "Only QUSDC transfers directly to a payer are looked at, one step back. A transfer between two addresses does not show that the same person controls both.",
    "A source that funds several payers can be a faucet, an exchange or a shared friend. It is shown as a fact about the transfers, not as a finding about anyone.",
    "Not finding a relationship is not evidence that none exists: it only means none appears in the transfers that were read.",
  ];
  if (!input.apiUrl) return { status: "off", asked: 0, of: input.payers.length, complete: 0, relations: [], coverage: EMPTY_COVERAGE(input.payers.length), perPayer: input.payers.map((p) => ({ payer: p.payer, lookup: "not-inspected" as const })), notes: [...notes, "No explorer index is configured for this deployment, so funding relationships cannot be looked up."] };
  const targets = input.payers.slice(0, FUNDING_LIMITS.maxPayers);
  const skipped = input.payers.slice(targets.length);
  if (skipped.length) notes.push(`Only the ${targets.length} payers with the most qualifying payments were looked up, of ${input.payers.length}. The other ${skipped.length} were not inspected, so nothing is said about them.`);
  const looked = await pooled(targets, FUNDING_LIMITS.concurrency, async (p) => ({ p, a: await lookupPayer(input, p.payer) }));
  const answers = looked.map(({ p, a }) => ({ p, a: a.kind === "ok" ? a : undefined, why: a.kind === "failed" ? a.why : undefined }));

  const cov = EMPTY_COVERAGE(input.payers.length);
  cov.asked = targets.length; cov.notInspected = skipped.length;
  const perPayer: FundingResult["perPayer"] = [];
  for (const x of answers) {
    let lookup: PayerLookup;
    if (x.a) {
      cov.inspected++; cov.droppedRecords += x.a.dropped;
      if (x.a.truncated) { cov.truncated++; lookup = "truncated"; }
      else if (x.a.transfers.length === 0) { cov.empty++; lookup = "empty"; }
      else { cov.withMatches++; lookup = "matches"; }
    } else {
      lookup = x.why!;
      if (x.why === "unavailable") cov.failed.unavailable++; else if (x.why === "rate-limited") cov.failed.rateLimited++; else if (x.why === "api-error") cov.failed.apiError++; else cov.failed.malformed++;
    }
    perPayer.push({ payer: x.p.payer, lookup });
  }
  for (const p of skipped) perPayer.push({ payer: p.payer, lookup: "not-inspected" });
  const failed = cov.failed.unavailable + cov.failed.rateLimited + cov.failed.apiError + cov.failed.malformed;

  if (failed === targets.length && targets.length > 0) {
    const why = cov.failed.rateLimited ? "The explorer asked for fewer requests (rate limit)." : cov.failed.apiError ? "The explorer answered with an error." : cov.failed.malformed ? "The explorer's answers could not be read." : "The explorer's token-transfer index did not answer.";
    return { status: "unavailable", asked: targets.length, of: input.payers.length, complete: 0, relations: [], coverage: cov, perPayer, notes: [...notes, `${why} No payer could be inspected, so no relationship was checked. This says nothing about the payers.`] };
  }
  if (failed) {
    const parts = [cov.failed.unavailable && `${cov.failed.unavailable} did not answer`, cov.failed.rateLimited && `${cov.failed.rateLimited} were refused for rate limiting`, cov.failed.apiError && `${cov.failed.apiError} returned an error`, cov.failed.malformed && `${cov.failed.malformed} returned an unreadable answer`].filter(Boolean);
    notes.push(`The explorer did not answer for ${failed} of ${targets.length} payers (${parts.join(", ")}). Those payers were not inspected.`);
  }
  if (cov.truncated) notes.push(`${cov.truncated} payer${cov.truncated === 1 ? " has" : "s have"} more transfers before the first payment than the ${FUNDING_LIMITS.perPayerLimit} that were read, so earlier funding may not be shown.`);
  if (cov.droppedRecords) notes.push(`${cov.droppedRecords} record${cov.droppedRecords === 1 ? "" : "s"} in the explorer's answers could not be read and ${cov.droppedRecords === 1 ? "was" : "were"} ignored.`);
  const truncated = cov.truncated;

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
      const tr: Transfer = t.at === p.firstPaymentAt ? { ...t, sameTime: true } : t;
      if (role) {
        const have = relations.find((r) => r.kind === "participant-funded-payer" && r.payer.toLowerCase() === p.payer.toLowerCase() && r.source.toLowerCase() === t.from.toLowerCase()) as Extract<FundingRelation, { kind: "participant-funded-payer" }> | undefined;
        if (have) have.transfers.push(tr); else relations.push({ kind: "participant-funded-payer", payer: p.payer, source: t.from, role, transfers: [tr] });
      }
      const g = bySource.get(t.from.toLowerCase()) ?? { payers: new Set<string>(), payerAddrs: [], transfers: [], source: t.from };
      if (!g.payers.has(p.payer.toLowerCase())) { g.payers.add(p.payer.toLowerCase()); g.payerAddrs.push(p.payer); }
      g.transfers.push(tr);
      bySource.set(t.from.toLowerCase(), g);
    }
  }
  for (const g of bySource.values()) if (g.payers.size >= 2) relations.push({ kind: "shared-source", source: g.source, payers: g.payerAddrs, transfers: g.transfers });
  relations.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "participant-funded-payer" ? -1 : 1) || ((a.kind === "shared-source" ? b.kind === "shared-source" ? b.payers.length - a.payers.length : 0 : 0)) || String(a.kind === "shared-source" ? a.source : a.payer).localeCompare(String(b.kind === "shared-source" ? b.source : b.payer)));
  const gaps = failed + truncated + skipped.length + cov.droppedRecords;
  return { status: gaps ? "partial" : "ready", asked: targets.length, of: input.payers.length, complete: targets.length - failed - truncated, relations, coverage: cov, perPayer, notes };
}

/** A result for when no lookup could be made at all (for example the settlement token could not be read). */
export function noLookup(payers: number, note: string): FundingResult {
  return { status: "unavailable", asked: 0, of: payers, complete: 0, relations: [], coverage: EMPTY_COVERAGE(payers), perPayer: [], notes: [note] };
}
