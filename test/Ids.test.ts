import { expect } from "chai";
import { parseId, shortId, U64_MAX, U256_MAX } from "../web/lib/ids";

// Programme and invoice ids come from the address bar. These tests guard the rule the pages rely on: an id is either a bigint
// that fits the contract's type, or undefined, and undefined is reported as "not found", never sent to the RPC.
describe("web/lib/ids: ids typed in the address bar", () => {
  it("accepts whole numbers up to the contract's types", () => {
    expect(parseId("1", U256_MAX)).to.equal(1n);
    expect(parseId("0", U256_MAX)).to.equal(0n);
    expect(parseId("007", U64_MAX)).to.equal(7n); // leading zeros are tolerated
    expect(parseId(U64_MAX.toString(), U64_MAX)).to.equal(U64_MAX);
    expect(parseId(U256_MAX.toString(), U256_MAX)).to.equal(U256_MAX);
  });

  it("refuses an id one past the type's maximum (invoice ids are uint64, programme ids uint256)", () => {
    expect(parseId((U64_MAX + 1n).toString(), U64_MAX)).to.equal(undefined);
    expect(parseId((U256_MAX + 1n).toString(), U256_MAX)).to.equal(undefined);
    // The same digits are fine as a programme id and not as an invoice id.
    expect(parseId((U64_MAX + 1n).toString(), U256_MAX)).to.equal(U64_MAX + 1n);
  });

  it("refuses anything that is not plain ASCII digits", () => {
    for (const bad of ["", " ", "abc", "1a", "-1", "+1", "1.5", "1e3", "0x10", "1 2", "１２", "1\n", "٣"]) {
      expect(parseId(bad, U256_MAX), JSON.stringify(bad)).to.equal(undefined);
    }
  });

  it("never hands a huge string to BigInt", () => {
    expect(parseId("9".repeat(5000), U256_MAX)).to.equal(undefined);
    expect(parseId("9".repeat(79), U256_MAX)).to.equal(undefined);
    expect(parseId("9".repeat(78), U256_MAX)).to.equal(undefined); // 78 digits, but above 2^256 - 1
    expect(parseId("1".repeat(78), U256_MAX)).to.equal(BigInt("1".repeat(78))); // 78 digits that still fit
  });

  it("shortens only ids too long for a heading", () => {
    expect(shortId("42")).to.equal("42");
    expect(shortId("1".repeat(24))).to.equal("1".repeat(24));
    expect(shortId("123456789012345678901234567890")).to.equal("123456789012…567890");
  });
});
