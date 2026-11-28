import { encodeAbiParameters, keccak256, type Address, type Hex } from "viem";

/**
 * The programme's immutable terms exactly as the contract hashes them (docs/POLICY_ENCODING.md): the `Terms` struct, which is all
 * fixed-size fields, so it is encoded inline as a tuple. `getProgram(id).terms` has this shape.
 */
export type PolicyTerms = {
  funder: Address; beneficiary: Address;
  start: bigint; end: bigint; minGap: bigint; minAmount: bigint;
  threshold1: number; amount1: bigint; threshold2: number; amount2: bigint;
};

const TERMS = [
  { name: "funder", type: "address" }, { name: "beneficiary", type: "address" },
  { name: "start", type: "uint64" }, { name: "end", type: "uint64" }, { name: "minGap", type: "uint64" },
  { name: "minAmount", type: "uint128" },
  { name: "threshold1", type: "uint32" }, { name: "amount1", type: "uint128" },
  { name: "threshold2", type: "uint32" }, { name: "amount2", type: "uint128" },
] as const;

/**
 * Recomputes `keccak256(abi.encode(chainId, contract, programId, terms, roster))` in the order the roster was supplied to
 * `createProgram`. Anyone can do this from public chain data, which is the point: the hash is an identifier for the terms, and the
 * stored terms stay authoritative. A different chain, contract, programme number, term or roster order gives a different hash.
 */
export function policyHashOf(i: { chainId: number | bigint; contract: Address; programId: bigint; terms: PolicyTerms; roster: readonly Address[] }): Hex {
  return keccak256(encodeAbiParameters(
    [{ type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "tuple", components: TERMS }, { type: "address[]" }],
    [BigInt(i.chainId), i.contract, i.programId, i.terms, [...i.roster]],
  ));
}

export type PolicyCheck = { matches: boolean; recomputed: Hex; stored: Hex };

/** Recomputes the hash from the stored terms and roster and compares it with the hash the contract stored. */
export function checkPolicyHash(i: Parameters<typeof policyHashOf>[0] & { stored: Hex }): PolicyCheck {
  const recomputed = policyHashOf(i);
  return { matches: recomputed.toLowerCase() === i.stored.toLowerCase(), recomputed, stored: i.stored };
}
