/**
 * Renewed contract review, 28 Nov 2026 (docs/archive/HACKATHON_PHASE_07.md section 2). `contracts/Footfall.sol` is unchanged since the first
 * audit (SHA-256 in docs/AUDIT.md); these tests add what a second reading found missing from the evidence, not new behaviour:
 *
 *   - the integer boundaries of every field type (uint128 amounts, uint64 times) are exercised at their extremes, not only in the middle;
 *   - tokens sent straight to the contract, which the accounting must ignore for ever;
 *   - two properties of the payer rule that the specification leaves to the code, pinned so the documentation cannot drift from them:
 *     the same wallet may make both qualifying payments, and the payer exclusion applies inside a wallet's own programme only.
 */
import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import type { Footfall, MockERC20 } from "../typechain-types";

const U = (n: number | string) => ethers.parseUnits(String(n), 6);
const DAY = 24 * 3600;
const REF = ethers.ZeroHash;
const MAX128 = 2n ** 128n - 1n;
const MAX64 = 2n ** 64n - 1n;

describe("Footfall: renewed review", () => {
  let funder: HardhatEthersSigner, builder: HardhatEthersSigner, outsider: HardhatEthersSigner;
  let m: HardhatEthersSigner[], c: HardhatEthersSigner[];
  let token: MockERC20, ff: Footfall, ffAddress: string;

  beforeEach(async () => {
    [funder, builder, outsider, ...c] = await ethers.getSigners();
    m = c.splice(0, 5);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    ffAddress = await ff.getAddress();
    for (const s of [funder, ...c, ...m]) await token.mint(s.address, U(1000));
    for (const s of [funder, ...c, ...m]) await token.connect(s).approve(ffAddress, ethers.MaxUint256);
  });

  async function create(o: { start?: bigint; end?: bigint; gap?: bigint; min?: bigint; t1?: number; a1?: bigint; t2?: number; a2?: bigint; roster?: string[]; from?: HardhatEthersSigner } = {}) {
    const now = BigInt(await time.latest());
    await ff.connect(o.from ?? funder).createProgram(
      { beneficiary: builder.address, start: o.start ?? now, end: o.end ?? now + BigInt(7 * DAY), minGap: o.gap ?? BigInt(DAY), minAmount: o.min ?? U("0.5") },
      o.roster ?? m.slice(0, 3).map((x) => x.address),
      [{ threshold: o.t1 ?? 2, amount: o.a1 ?? U(5) }, { threshold: o.t2 ?? 3, amount: o.a2 ?? U(20) }],
    );
    return ff.programCount();
  }
  const invoice = async (id: bigint, who: HardhatEthersSigner, amount: bigint) => { await ff.connect(who).createInvoice(id, amount, REF); return (await ff.getProgram(id)).invoiceCount; };

  describe("integer boundaries", () => {
    it("escrows, earns, claims and refunds rewards of 2^128 - 1 exactly, with a minimum of 2^128 - 1", async () => {
      await token.mint(funder.address, 2n * MAX128);
      await token.mint(c[0].address, 2n * MAX128);
      const id = await create({ min: MAX128, t1: 1, a1: MAX128, t2: 2, a2: MAX128 });
      const before = await token.balanceOf(ffAddress);
      expect(before).to.equal(2n * MAX128);
      expect(await ff.totalOpenLiabilities()).to.equal(2n * MAX128);
      const e = await ff.escrow(id);
      expect([e.deposited, e.earned, e.locked, e.claimed, e.refunded, e.remaining]).to.deep.equal([2n * MAX128, 0n, 2n * MAX128, 0n, 0n, 2n * MAX128]);

      // the merchant is paid the largest amount the type allows, twice, and activates; tier 1 (one wallet) is earned
      const i1 = await invoice(id, m[0], MAX128);
      await ff.connect(c[0]).payInvoice(id, i1);
      expect(await token.balanceOf(m[0].address)).to.equal(U(1000) + MAX128);
      await time.increase(DAY);
      const i2 = await invoice(id, m[0], MAX128);
      await ff.connect(c[0]).payInvoice(id, i2);
      expect(await ff.tierState(id, 1)).to.equal(1); // EARNED
      expect(await token.balanceOf(m[0].address)).to.equal(U(1000) + 2n * MAX128);

      // settlement moves exactly the stored amounts
      await ff.connect(outsider).claim(id, 1);
      expect(await token.balanceOf(builder.address)).to.equal(MAX128);
      await time.increase(8 * DAY);
      const funderBefore = await token.balanceOf(funder.address);
      await ff.connect(outsider).refund(id, 2);
      expect((await token.balanceOf(funder.address)) - funderBefore).to.equal(MAX128);
      expect(await ff.totalOpenLiabilities()).to.equal(0n);
      expect(await token.balanceOf(ffAddress)).to.equal(0n);
    });

    it("accepts the widest window the types allow and the longest legal interval, and refuses an interval equal to the window", async () => {
      await expect(create({ start: 0n, end: MAX64, gap: MAX64 })).to.be.revertedWithCustomError(ff, "InvalidGap");
      const id = await create({ start: 0n, end: MAX64, gap: MAX64 - 1n });
      const p = await ff.getProgram(id);
      expect([p.terms.start, p.terms.end, p.terms.minGap]).to.deep.equal([0n, MAX64, MAX64 - 1n]);
      expect(await ff.isActive(id)).to.equal(true);
      // two payments, however far apart in the lifetime of anyone alive, cannot reach an interval of 2^64 - 2 seconds
      const i1 = await invoice(id, m[0], U("0.5")); await ff.connect(c[0]).payInvoice(id, i1);
      await time.increase(400 * DAY);
      const i2 = await invoice(id, m[0], U("0.5")); await ff.connect(c[0]).payInvoice(id, i2);
      const merchant = await ff.getMerchant(id, m[0].address);
      expect(merchant.paidCount).to.equal(2n);
      expect(merchant.activated).to.equal(false);
    });

    it("refuses an amount of 2^128 at the ABI boundary instead of wrapping it to zero", async () => {
      const id = await create();
      const data = ff.interface.encodeFunctionData("createInvoice", [id, U("0.5"), REF]);
      // replace the amount word (the second argument) with 2^128: a value that does not fit a uint128
      const dirty = data.slice(0, 2 + 8 + 64) + (2n ** 128n).toString(16).padStart(64, "0") + data.slice(2 + 8 + 128);
      await expect(m[0].sendTransaction({ to: ffAddress, data: dirty })).to.be.reverted;
      expect((await ff.getProgram(id)).invoiceCount).to.equal(0n);
    });

    it("answers for programme ids beyond the counter: the largest uint256 is unknown, and unknown invoices are empty rather than errors", async () => {
      await expect(ff.getProgram(2n ** 256n - 1n)).to.be.revertedWithCustomError(ff, "UnknownProgram");
      await expect(ff.getRoster(0)).to.be.revertedWithCustomError(ff, "UnknownProgram");
      const inv = await ff.getInvoice(2n ** 255n, 1);
      expect(inv.merchant).to.equal(ethers.ZeroAddress);
      expect(await ff.isEnrolled(2n ** 255n, m[0].address)).to.equal(false);
    });
  });

  describe("tokens sent straight to the contract", () => {
    it("are never liabilities, never a deposit, never withdrawable, and do not disturb the exact-deposit check", async () => {
      await token.connect(c[0]).transfer(ffAddress, U(7)); // before any programme
      expect(await ff.totalOpenLiabilities()).to.equal(0n);
      const id = await create(); // deposits 25
      expect(await ff.totalOpenLiabilities()).to.equal(U(25));
      expect(await token.balanceOf(ffAddress)).to.equal(U(32));

      await token.connect(c[1]).transfer(ffAddress, U(3)); // while a programme is open
      expect(await ff.totalOpenLiabilities()).to.equal(U(25));
      const e = await ff.escrow(id);
      expect(e.remaining).to.equal(U(25));

      // a second programme is funded and checked against its own deposit, not against the larger balance
      await create({ roster: m.slice(2, 5).map((x) => x.address) });
      expect(await ff.totalOpenLiabilities()).to.equal(U(50));
      expect(await token.balanceOf(ffAddress)).to.equal(U(60));

      // settle everything: only the donations remain, and no function can move them
      await time.increase(8 * DAY);
      for (const p of [1n, 2n]) for (const t of [1, 2] as const) await ff.connect(outsider).refund(p, t);
      expect(await ff.totalOpenLiabilities()).to.equal(0n);
      expect(await token.balanceOf(ffAddress)).to.equal(U(10)); // 7 + 3, stuck for good
      await expect(ff.connect(outsider).refund(1, 1)).to.be.revertedWithCustomError(ff, "TierNotUnmet");
      await expect(ff.connect(funder).claim(1, 1)).to.be.revertedWithCustomError(ff, "TierNotEarned");
    });
  });

  describe("the payer rule, as the code has it", () => {
    it("lets one wallet make both qualifying payments of a merchant: the contract does not ask for distinct payers", async () => {
      const id = await create();
      const i1 = await invoice(id, m[0], U("0.5")); await ff.connect(c[0]).payInvoice(id, i1);
      await time.increase(DAY);
      const i2 = await invoice(id, m[0], U("0.5")); await ff.connect(c[0]).payInvoice(id, i2);
      const merchant = await ff.getMerchant(id, m[0].address);
      expect(merchant.activated).to.equal(true);
      expect((await ff.getInvoice(id, i1)).payer).to.equal((await ff.getInvoice(id, i2)).payer);
      // This is documented, not hidden: it is the reason the integrity page reports "same payer" for each activation.
    });

    it("excludes an enrolled wallet as a payer only inside its own programme", async () => {
      const a = await create({ roster: [m[0].address, m[1].address, m[2].address] });
      const b = await create({ roster: [m[3].address, m[4].address, outsider.address], from: c[3] }); // a different funder, so programme a's funder holds no role in b
      const inB = await invoice(b, m[3], U("0.5"));
      // m[0] is enrolled in programme a, so it cannot pay in a ...
      const inA = await invoice(a, m[1], U("0.5"));
      await expect(ff.connect(m[0]).payInvoice(a, inA)).to.be.revertedWithCustomError(ff, "PayerNotEligible");
      // ... but it is just another customer in b, where it is not enrolled
      await ff.connect(m[0]).payInvoice(b, inB);
      expect((await ff.getInvoice(b, inB)).payer).to.equal(m[0].address);
      // and the funder of programme a can pay in b, where it holds no role
      const inB2 = await invoice(b, m[4], U("0.5"));
      await ff.connect(funder).payInvoice(b, inB2);
      expect((await ff.getInvoice(b, inB2)).payer).to.equal(funder.address);
    });
  });
});
