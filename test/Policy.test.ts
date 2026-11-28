import { expect } from "chai";
import { ethers, network } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { checkPolicyHash, policyHashOf, type PolicyTerms } from "../web/lib/policy";
import type { Footfall, MockERC20 } from "../typechain-types";

// The policy hash identifies a programme's immutable terms and anyone can recompute it from public data. These tests build a real
// programme on the in-process chain, then recompute the hash in the browser library and compare it with the one the contract stored.

const U = (n: number) => BigInt(Math.round(n * 1_000_000));

describe("web/lib/policy: the policy hash can be recomputed from public data", () => {
  let ff: Footfall;
  let token: MockERC20;
  let funder: string, builder: string;
  let roster: string[];
  let chainId: bigint;
  let contract: `0x${string}`;
  let id: bigint;
  let terms: PolicyTerms;

  before(async () => {
    const signers = await ethers.getSigners();
    funder = signers[0].address; builder = signers[1].address;
    roster = signers.slice(2, 7).map((s) => s.address);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    contract = (await ff.getAddress()) as `0x${string}`;
    await token.mint(funder, U(1000));
    await token.approve(contract, ethers.MaxUint256);
    const now = await time.latest();
    await ff.createProgram({ beneficiary: builder, start: now, end: now + 7 * 86400, minGap: 86400, minAmount: U(0.5) }, roster, [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }]);
    id = await ff.programCount();
    chainId = (await ethers.provider.getNetwork()).chainId;
    const p = await ff.getProgram(id);
    terms = {
      funder: p.terms.funder as `0x${string}`, beneficiary: p.terms.beneficiary as `0x${string}`,
      start: p.terms.start, end: p.terms.end, minGap: p.terms.minGap, minAmount: p.terms.minAmount,
      threshold1: Number(p.terms.threshold1), amount1: p.terms.amount1, threshold2: Number(p.terms.threshold2), amount2: p.terms.amount2,
    };
  });

  const input = () => ({ chainId, contract, programId: id, terms, roster: roster as `0x${string}`[] });

  it("matches the hash the contract stored", async () => {
    const stored = (await ff.getProgram(id)).policyHash as `0x${string}`;
    const check = checkPolicyHash({ ...input(), stored });
    expect(check.matches).to.equal(true);
    expect(check.recomputed).to.equal(stored);
    expect(network.name).to.equal("hardhat");
  });

  it("reads the roster back in the order it was supplied", async () => {
    expect([...(await ff.getRoster(id))]).to.deep.equal(roster);
  });

  it("changes when any single term changes", async () => {
    const base = policyHashOf(input());
    const variants: Partial<PolicyTerms>[] = [
      { beneficiary: roster[0] as `0x${string}` }, { start: terms.start + 1n }, { end: terms.end + 1n }, { minGap: terms.minGap + 1n },
      { minAmount: terms.minAmount + 1n }, { threshold1: terms.threshold1 + 1 }, { amount1: terms.amount1 + 1n },
      { threshold2: terms.threshold2 + 1 }, { amount2: terms.amount2 + 1n },
    ];
    for (const v of variants) expect(policyHashOf({ ...input(), terms: { ...terms, ...v } }), JSON.stringify(Object.keys(v))).to.not.equal(base);
  });

  it("changes with the roster order, the programme number, the chain and the contract", () => {
    const base = policyHashOf(input());
    expect(policyHashOf({ ...input(), roster: [...roster].reverse() as `0x${string}`[] })).to.not.equal(base);
    expect(policyHashOf({ ...input(), roster: roster.slice(0, 4) as `0x${string}`[] })).to.not.equal(base);
    expect(policyHashOf({ ...input(), programId: id + 1n })).to.not.equal(base);
    expect(policyHashOf({ ...input(), chainId: chainId + 1n })).to.not.equal(base);
    expect(policyHashOf({ ...input(), contract: roster[0] as `0x${string}` })).to.not.equal(base);
  });

  it("reports a mismatch when the stored hash is not the recomputed one", () => {
    const check = checkPolicyHash({ ...input(), stored: `0x${"11".repeat(32)}` });
    expect(check.matches).to.equal(false);
  });

  it("compares hashes without regard to letter case", async () => {
    const stored = (await ff.getProgram(id)).policyHash;
    expect(checkPolicyHash({ ...input(), stored: stored.toUpperCase().replace("0X", "0x") as `0x${string}` }).matches).to.equal(true);
  });
});
