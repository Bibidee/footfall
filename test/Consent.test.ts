import { expect } from "chai";
import { privateKeyToAccount } from "viem/accounts";
import { CONSENT_TYPES, consentTypedData, decodeRequest, encodeRequest, encodeResponse, parseResponses, proposalHash, verifyConsent, type ConsentRequest, type Proposal } from "../web/lib/consent";

// Consent evidence is an off-chain EIP-712 signature by a merchant over one exact proposed programme. These tests sign with throwaway
// keys that exist only in this file (public test vectors, never funded) and check what a signature does and does not prove.

const KEY = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const merchants = [1, 2, 3, 4].map((n) => privateKeyToAccount(KEY(n)));
const stranger = privateKeyToAccount(KEY(99));
const FUNDER = "0x00000000000000000000000000000000000000f0" as const;
const BUILDER = "0x00000000000000000000000000000000000000b0" as const;
const CONTRACT = "0x5f76accd3f22a8d94e5b34f00858646717c6a471" as const;
const NONCE = `0x${"ab".repeat(32)}` as const;

const proposal = (over: Partial<Proposal> = {}): Proposal => ({
  chainId: 1990, contract: CONTRACT, funder: FUNDER, beneficiary: BUILDER, start: 1000n, end: 100_000n, minGap: 3600n, minAmount: 500_000n,
  threshold1: 2, amount1: 5_000_000n, threshold2: 4, amount2: 20_000_000n, roster: merchants.map((m) => m.address), ...over,
});
const request = (m = merchants[0], p = proposal(), expiry = 2_000_000): ConsentRequest => ({ merchant: m.address, nonce: NONCE, expiry, proposal: p });
async function sign(m = merchants[0], r = request(m)) {
  const td = consentTypedData(r);
  return m.signTypedData({ domain: td.domain, types: td.types, primaryType: td.primaryType, message: td.message });
}

describe("web/lib/consent: proposal identifier", () => {
  it("is a stable hash of the chain, contract, terms and the roster in order", () => {
    const h = proposalHash(proposal());
    expect(h).to.match(/^0x[0-9a-f]{64}$/);
    expect(proposalHash(proposal())).to.equal(h);
  });

  it("changes with any term, the roster or its order, the chain and the contract", () => {
    const base = proposalHash(proposal());
    const variants: Partial<Proposal>[] = [
      { funder: BUILDER }, { beneficiary: FUNDER }, { start: 1001n }, { end: 100_001n }, { minGap: 3601n }, { minAmount: 500_001n },
      { threshold1: 3 }, { amount1: 5_000_001n }, { threshold2: 3 }, { amount2: 20_000_001n },
      { roster: [...proposal().roster].reverse() }, { roster: proposal().roster.slice(0, 3) }, { chainId: 1 }, { contract: FUNDER },
    ];
    for (const v of variants) expect(proposalHash(proposal(v)), JSON.stringify(Object.keys(v))).to.not.equal(base);
  });
});

describe("web/lib/consent: signing and verifying", () => {
  it("a merchant's signature over the exact proposal verifies", async () => {
    const r = request();
    const sig = await sign(merchants[0], r);
    expect(await verifyConsent(r.proposal, { merchant: r.merchant, nonce: r.nonce, expiry: r.expiry, signature: sig }, 1_500_000)).to.deep.equal({ kind: "valid" });
  });

  it("binds the signature to the chain and the contract through the signing domain", () => {
    const d = consentTypedData(request()).domain;
    expect(d).to.deep.equal({ name: "Footfall roster consent", version: "1", chainId: 1990, verifyingContract: CONTRACT });
    expect(CONSENT_TYPES.RosterConsent.map((f) => f.name)).to.deep.equal(["merchant", "funder", "beneficiary", "terms", "nonce", "expiry"]);
  });

  it("does not verify against a different proposal: one changed term, a different roster, another chain", async () => {
    const r = request();
    const sig = await sign(merchants[0], r);
    const resp = { merchant: r.merchant, nonce: r.nonce, expiry: r.expiry, signature: sig };
    for (const other of [proposal({ amount2: 20_000_001n }), proposal({ minGap: 1n }), proposal({ chainId: 1 }), proposal({ beneficiary: FUNDER }), proposal({ contract: FUNDER })]) {
      expect((await verifyConsent(other, resp, 1_500_000)).kind).to.equal("wrong-signer");
    }
  });

  it("does not verify when the nonce or expiry in the response differ from what was signed", async () => {
    const r = request();
    const sig = await sign(merchants[0], r);
    expect((await verifyConsent(r.proposal, { merchant: r.merchant, nonce: `0x${"cd".repeat(32)}`, expiry: r.expiry, signature: sig }, 1_500_000)).kind).to.equal("wrong-signer");
    expect((await verifyConsent(r.proposal, { merchant: r.merchant, nonce: r.nonce, expiry: r.expiry + 1, signature: sig }, 1_500_000)).kind).to.equal("wrong-signer");
  });

  it("does not accept a signature from another wallet as the merchant's", async () => {
    const r = request(merchants[0]);
    const sig = await sign(stranger, { ...r, merchant: stranger.address });
    expect((await verifyConsent(r.proposal, { merchant: r.merchant, nonce: r.nonce, expiry: r.expiry, signature: sig }, 1_500_000)).kind).to.equal("wrong-signer");
  });

  it("refuses a wallet that is not in the roster, even with a valid signature of its own", async () => {
    const p = proposal();
    const r = { merchant: stranger.address, nonce: NONCE, expiry: 2_000_000, proposal: p } as ConsentRequest;
    const sig = await sign(stranger, r);
    expect(await verifyConsent(p, { merchant: stranger.address, nonce: NONCE, expiry: 2_000_000, signature: sig }, 1_500_000)).to.deep.equal({ kind: "not-in-roster" });
  });

  it("reports an expired consent, at the expiry second", async () => {
    const r = request(merchants[1], proposal(), 5000);
    const sig = await sign(merchants[1], r);
    const resp = { merchant: r.merchant, nonce: r.nonce, expiry: 5000, signature: sig };
    expect((await verifyConsent(r.proposal, resp, 4999)).kind).to.equal("valid");
    expect(await verifyConsent(r.proposal, resp, 5000)).to.deep.equal({ kind: "expired", at: 5000 });
  });

  it("reports a malformed signature as bad, without throwing", async () => {
    const r = request();
    const resp = { merchant: r.merchant, nonce: r.nonce, expiry: r.expiry, signature: `0x${"00".repeat(65)}` as const };
    expect(["bad-signature", "wrong-signer"]).to.include((await verifyConsent(r.proposal, resp, 1_500_000)).kind);
  });
});

describe("web/lib/consent: the request in a link and the response back", () => {
  it("round-trips a request through the link encoding, exactly", () => {
    const r = request();
    const back = decodeRequest(encodeRequest(r));
    expect(back.ok).to.equal(true);
    if (back.ok) {
      expect(proposalHash(back.request.proposal)).to.equal(proposalHash(r.proposal));
      expect(back.request.merchant).to.equal(r.merchant);
      expect(back.request.expiry).to.equal(r.expiry);
    }
  });

  it("refuses links that are empty, cut off, tampered with, oversized or not about the wallet's own roster", () => {
    const good = encodeRequest(request());
    for (const bad of ["", "###", good.slice(0, good.length - 40), good + "AAAA".repeat(4000), "e30", btoa("not json").replace(/=/g, "")]) expect(decodeRequest(bad).ok, bad.slice(0, 20)).to.equal(false);
    const notInRoster = encodeRequest({ ...request(), merchant: stranger.address });
    const d = decodeRequest(notInRoster);
    expect(d.ok).to.equal(false);
    if (!d.ok) expect(d.why).to.match(/not in the roster/);
  });

  it("refuses a link with fewer than three wallets, a second threshold beyond the roster, or an address that is not one", () => {
    expect(decodeRequest(encodeRequest(request(merchants[0], proposal({ roster: merchants.slice(0, 2).map((m) => m.address) })))).ok).to.equal(false);
    expect(decodeRequest(encodeRequest(request(merchants[0], proposal({ threshold2: 9 })))).ok).to.equal(false);
    expect(decodeRequest(encodeRequest(request(merchants[0], proposal({ funder: "nope" as never })))).ok).to.equal(false);
  });

  it("parses one response per line and names the lines that are not responses", async () => {
    const r = request(merchants[2]);
    const sig = await sign(merchants[2], r);
    const good = encodeResponse({ merchant: r.merchant, nonce: r.nonce, expiry: r.expiry, signature: sig });
    const parsed = parseResponses(`${good}\n\nnot json\n{"merchant":"0x1"}\n${good}`);
    expect(parsed.map((p) => [p.line, !!p.response])).to.deep.equal([[1, true], [3, false], [4, false], [5, true]]);
    expect(parsed[1].problem).to.match(/not valid JSON/);
    expect(parsed[2].problem).to.match(/not a consent response/);
  });

  it("keeps at most 120 response lines", () => {
    expect(parseResponses(Array.from({ length: 300 }, () => "x").join("\n"))).to.have.length(120);
  });
});
