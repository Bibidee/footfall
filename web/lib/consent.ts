import { encodeAbiParameters, isAddress, keccak256, verifyTypedData, type Address, type Hex } from "viem";

/**
 * Merchant consent evidence: an off-chain, wallet-signed statement that a merchant agrees to be listed in one specific proposed programme.
 *
 * What it is: an EIP-712 signature over (merchant, funder, builder, a hash of the exact terms and roster, a nonce, an expiry), bound to the
 * chain and the Footfall contract by the signing domain. The signature proves that whoever controls that wallet saw those terms and signed.
 * It is verified here with plain signature recovery; nothing is sent anywhere, and nothing is needed to view a programme.
 *
 * What it is not: the contract does not check it. It does not make the programme safer, does not enrol or un-enrol anyone, and is not stored
 * on-chain: the funder holds the records. It does not prove the signer is a legitimate business, and a wallet that changed hands signs for
 * its new holder. Signatures from smart-contract wallets (which use ERC-1271) cannot be checked by recovery and are reported as such.
 */

export type Proposal = {
  chainId: number; contract: Address; funder: Address; beneficiary: Address;
  start: bigint; end: bigint; minGap: bigint; minAmount: bigint;
  threshold1: number; amount1: bigint; threshold2: number; amount2: bigint;
  /** The cohort in the order it would be supplied to `createProgram`. */
  roster: Address[];
};

const TERMS = [
  { name: "funder", type: "address" }, { name: "beneficiary", type: "address" },
  { name: "start", type: "uint64" }, { name: "end", type: "uint64" }, { name: "minGap", type: "uint64" },
  { name: "minAmount", type: "uint128" },
  { name: "threshold1", type: "uint32" }, { name: "amount1", type: "uint128" },
  { name: "threshold2", type: "uint32" }, { name: "amount2", type: "uint128" },
] as const;

/**
 * The identifier of a proposed programme: the same encoding as the policy hash (docs/POLICY_ENCODING.md) with no programme number, because
 * none exists yet. Once the programme is created, anyone can recompute this from its stored terms and roster and see that a consent
 * record was given for exactly it.
 */
export function proposalHash(p: Proposal): Hex {
  return keccak256(encodeAbiParameters(
    [{ type: "uint256" }, { type: "address" }, { type: "tuple", components: TERMS }, { type: "address[]" }],
    [BigInt(p.chainId), p.contract, { funder: p.funder, beneficiary: p.beneficiary, start: p.start, end: p.end, minGap: p.minGap, minAmount: p.minAmount, threshold1: p.threshold1, amount1: p.amount1, threshold2: p.threshold2, amount2: p.amount2 }, [...p.roster]],
  ));
}

export type ConsentRequest = { merchant: Address; nonce: Hex; expiry: number; proposal: Proposal };

export const CONSENT_TYPES = {
  RosterConsent: [
    { name: "merchant", type: "address" }, { name: "funder", type: "address" }, { name: "beneficiary", type: "address" },
    { name: "terms", type: "bytes32" }, { name: "nonce", type: "bytes32" }, { name: "expiry", type: "uint64" },
  ],
} as const;

/** What the wallet shows the merchant to sign. */
export function consentTypedData(r: ConsentRequest) {
  return {
    domain: { name: "Footfall roster consent", version: "1", chainId: r.proposal.chainId, verifyingContract: r.proposal.contract },
    types: CONSENT_TYPES,
    primaryType: "RosterConsent" as const,
    message: { merchant: r.merchant, funder: r.proposal.funder, beneficiary: r.proposal.beneficiary, terms: proposalHash(r.proposal), nonce: r.nonce, expiry: BigInt(r.expiry) },
  };
}

// ---- the request that travels in a link (the fragment, so it is never sent to a server)

const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
const unjson = (s: string) => JSON.parse(s, (_, v) => (typeof v === "string" && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v));
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export function encodeRequest(r: ConsentRequest): string { return b64(json(r)); }

const ADDR = (x: unknown): x is Address => typeof x === "string" && isAddress(x, { strict: false });
const HEX32 = (x: unknown): x is Hex => typeof x === "string" && /^0x[0-9a-fA-F]{64}$/.test(x);

/** Reads a request out of a link, strictly. Anything unexpected is refused with a reason, never half-accepted. */
export function decodeRequest(s: string): { ok: true; request: ConsentRequest } | { ok: false; why: string } {
  if (!s || s.length > 12_000 || !/^[A-Za-z0-9_-]+$/.test(s)) return { ok: false, why: "This consent link is not valid: it is empty, too long, or contains characters that cannot belong to one." };
  let r: any;
  try { r = unjson(unb64(s)); } catch { return { ok: false, why: "This consent link could not be read. It may have been cut off when it was copied." }; }
  const p = r?.proposal;
  const big = (x: unknown) => typeof x === "bigint" && x >= 0n && x < 2n ** 128n;
  const ok = r && ADDR(r.merchant) && HEX32(r.nonce) && Number.isInteger(r.expiry) && r.expiry > 0 && p
    && Number.isInteger(p.chainId) && ADDR(p.contract) && ADDR(p.funder) && ADDR(p.beneficiary)
    && big(p.start) && big(p.end) && big(p.minGap) && big(p.minAmount) && big(p.amount1) && big(p.amount2)
    && Number.isInteger(p.threshold1) && Number.isInteger(p.threshold2) && p.threshold1 >= 1 && p.threshold2 > p.threshold1
    && Array.isArray(p.roster) && p.roster.length >= 3 && p.roster.length <= 50 && p.roster.every(ADDR) && p.threshold2 <= p.roster.length;
  if (!ok) return { ok: false, why: "This consent link does not describe a valid proposed programme." };
  if (!p.roster.some((a: string) => a.toLowerCase() === r.merchant.toLowerCase())) return { ok: false, why: "The wallet this link was prepared for is not in the roster it describes." };
  return { ok: true, request: r as ConsentRequest };
}

// ---- the answer that travels back to the funder

export type ConsentResponse = { merchant: Address; nonce: Hex; expiry: number; signature: Hex };

export function encodeResponse(r: ConsentResponse): string { return JSON.stringify(r); }

export type ParsedResponse = { line: number; response?: ConsentResponse; problem?: string };

/** One response per line (a JSON object). A line that is not one is reported with its number, never skipped silently. */
export function parseResponses(text: string): ParsedResponse[] {
  return text.split(/\r?\n/).map((l, i) => ({ l: l.trim(), n: i + 1 })).filter((x) => x.l !== "").slice(0, 120).map(({ l, n }) => {
    try {
      const r = JSON.parse(l);
      if (ADDR(r?.merchant) && HEX32(r?.nonce) && Number.isInteger(r?.expiry) && typeof r?.signature === "string" && /^0x[0-9a-fA-F]{130}$/.test(r.signature)) return { line: n, response: r as ConsentResponse };
      return { line: n, problem: "is not a consent response (it needs merchant, nonce, expiry and a 65-byte signature)" };
    } catch { return { line: n, problem: "is not valid JSON" }; }
  });
}

export type ConsentStatus =
  | { kind: "valid" }
  | { kind: "expired"; at: number }
  | { kind: "not-in-roster" }
  | { kind: "wrong-signer" }
  | { kind: "bad-signature" };

/** Checks one response against the proposal it is meant for. `nowSec` is the chain's time, for the expiry. */
export async function verifyConsent(proposal: Proposal, r: ConsentResponse, nowSec: number): Promise<ConsentStatus> {
  if (!proposal.roster.some((a) => a.toLowerCase() === r.merchant.toLowerCase())) return { kind: "not-in-roster" };
  if (r.expiry <= nowSec) return { kind: "expired", at: r.expiry };
  const td = consentTypedData({ merchant: r.merchant, nonce: r.nonce, expiry: r.expiry, proposal });
  try {
    const ok = await verifyTypedData({ address: r.merchant, domain: td.domain, types: td.types, primaryType: td.primaryType, message: td.message, signature: r.signature });
    return ok ? { kind: "valid" } : { kind: "wrong-signer" };
  } catch {
    return { kind: "bad-signature" };
  }
}
