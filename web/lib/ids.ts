/**
 * Programme and invoice ids come from the address bar, so they are untrusted text. The contract takes a uint256 programme id
 * and a uint64 invoice id: anything larger cannot exist, and must be reported as "not found", not sent to the RPC (where the
 * ABI encoder would refuse it and the page would blame the connection).
 */
export const U64_MAX = 2n ** 64n - 1n;
export const U256_MAX = 2n ** 256n - 1n;

/** An id as it is shown in a heading: whatever was typed in the address bar must not be able to stretch the page. */
export const shortId = (id: string) => (id.length > 24 ? `${id.slice(0, 12)}…${id.slice(-6)}` : id);

/** The id as a bigint, or undefined if the text is not a whole number that fits in `max`. Leading zeros are accepted. */
export function parseId(text: string, max: bigint): bigint | undefined {
  // 78 digits hold 2^256; checking the length first keeps a huge string from ever reaching BigInt().
  if (!/^\d{1,78}$/.test(text)) return undefined;
  const n = BigInt(text);
  return n <= max ? n : undefined;
}
