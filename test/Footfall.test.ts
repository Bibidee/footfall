import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import type { Footfall, MockERC20, MockFeeToken, MockReentrantToken } from "../typechain-types";

const U = (n: number | string) => ethers.parseUnits(String(n), 6);
const DAY = 24 * 3600;
const MIN = U("0.5");
const REF = ethers.ZeroHash;

enum TS { UNMET, EARNED, CLAIMED, REFUNDED }

describe("Footfall", () => {
  let funder: HardhatEthersSigner, builder: HardhatEthersSigner, outsider: HardhatEthersSigner;
  let m: HardhatEthersSigner[]; // 5 enrolled merchants
  let c: HardhatEthersSigner[]; // customers
  let token: MockERC20;
  let ff: Footfall;

  async function deployCore() {
    [funder, builder, outsider, ...c] = await ethers.getSigners();
    m = c.splice(0, 5);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    await token.mint(funder.address, U(1000));
    for (const s of c) await token.mint(s.address, U(1000));
    await token.mint(builder.address, U(1000));
    await token.mint(m[0].address, U(1000));
    await token.connect(funder).approve(await ff.getAddress(), ethers.MaxUint256);
    for (const s of [...c, builder, m[0]]) await token.connect(s).approve(await ff.getAddress(), ethers.MaxUint256);
  }

  type Opts = {
    roster?: string[]; start?: number; end?: number; gap?: number; minAmount?: bigint;
    t1?: number; a1?: bigint; t2?: number; a2?: bigint; beneficiary?: string; from?: HardhatEthersSigner;
  };
  async function create(o: Opts = {}) {
    const now = await time.latest();
    const policy = {
      beneficiary: o.beneficiary ?? builder.address,
      start: o.start ?? now,
      end: o.end ?? now + 7 * DAY,
      minGap: o.gap ?? DAY,
      minAmount: o.minAmount ?? MIN,
    };
    const tiers: [{ threshold: number; amount: bigint }, { threshold: number; amount: bigint }] = [
      { threshold: o.t1 ?? 2, amount: o.a1 ?? U(5) },
      { threshold: o.t2 ?? 4, amount: o.a2 ?? U(20) },
    ];
    const roster = o.roster ?? m.map((x) => x.address);
    const tx = await ff.connect(o.from ?? funder).createProgram(policy, roster, tiers);
    await tx.wait();
    return { id: await ff.programCount(), policy, tx };
  }
  async function invoice(id: bigint, who: HardhatEthersSigner, amt: bigint = MIN) {
    await ff.connect(who).createInvoice(id, amt, REF);
    return (await ff.getProgram(id)).invoiceCount;
  }
  async function pay(id: bigint, inv: bigint, who: HardhatEthersSigner) {
    return ff.connect(who).payInvoice(id, inv);
  }
  /** merchant makes first payment, waits the gap, makes the repeat payment => activated */
  async function activate(id: bigint, who: HardhatEthersSigner, payer = c[0]) {
    const i1 = await invoice(id, who);
    await pay(id, i1, payer);
    await time.increase(DAY);
    const i2 = await invoice(id, who);
    await pay(id, i2, payer);
  }

  beforeEach(deployCore);

  describe("createProgram", () => {
    it("escrows exactly tier total, stores terms, emits ProgramCreated with policy hash", async () => {
      const { id, policy, tx } = await create();
      expect(await token.balanceOf(await ff.getAddress())).to.equal(U(25));
      const p = await ff.getProgram(id);
      expect(p.terms.funder).to.equal(funder.address);
      expect(p.terms.beneficiary).to.equal(builder.address);
      expect(p.rosterSize).to.equal(5);
      expect(p.terms.minGap).to.equal(policy.minGap);
      await expect(tx).to.emit(ff, "ProgramCreated").withArgs(id, p.policyHash);
      const escrow = await ff.escrow(id);
      expect(escrow.deposited).to.equal(U(25));
      expect(escrow.locked).to.equal(U(25));
      expect(escrow.remaining).to.equal(U(25));
    });

    it("policy hash matches the published encoding", async () => {
      const { id } = await create();
      const p = await ff.getProgram(id);
      const coder = ethers.AbiCoder.defaultAbiCoder();
      const t = p.terms;
      const enc = coder.encode(
        ["uint256", "address", "uint256",
          "tuple(address,address,uint64,uint64,uint64,uint128,uint32,uint128,uint32,uint128)", "address[]"],
        [(await ethers.provider.getNetwork()).chainId, await ff.getAddress(), id,
          [t.funder, t.beneficiary, t.start, t.end, t.minGap, t.minAmount, t.threshold1, t.amount1, t.threshold2, t.amount2],
          m.map((x) => x.address)],
      );
      expect(ethers.keccak256(enc)).to.equal(p.policyHash);
    });

    it("rejects duplicate roster entry", async () => {
      const r = m.map((x) => x.address);
      r[4] = r[0];
      await expect(create({ roster: r })).to.be.revertedWithCustomError(ff, "DuplicateRosterEntry");
    });
    it("rejects zero / funder / beneficiary in roster", async () => {
      const r = m.map((x) => x.address);
      for (const bad of [ethers.ZeroAddress, funder.address, builder.address]) {
        const rr = [...r]; rr[0] = bad;
        await expect(create({ roster: rr })).to.be.revertedWithCustomError(ff, "RosterEntryInvalid");
      }
    });
    it("enforces roster size 3..50", async () => {
      await expect(create({ roster: m.slice(0, 2).map((x) => x.address), t1: 1, t2: 2 }))
        .to.be.revertedWithCustomError(ff, "RosterSizeOutOfRange");
      const many = Array.from({ length: 51 }, () => ethers.Wallet.createRandom().address);
      await expect(create({ roster: many })).to.be.revertedWithCustomError(ff, "RosterSizeOutOfRange");
      const fifty = Array.from({ length: 50 }, () => ethers.Wallet.createRandom().address);
      await create({ roster: fifty, t1: 10, t2: 50 }); // boundary accepted
    });
    it("rejects zero values and malformed policy", async () => {
      await expect(create({ beneficiary: ethers.ZeroAddress })).to.be.revertedWithCustomError(ff, "ZeroAddress");
      await expect(create({ beneficiary: funder.address })).to.be.revertedWithCustomError(ff, "FunderIsBeneficiary");
      await expect(create({ minAmount: 0n })).to.be.revertedWithCustomError(ff, "InvalidMinAmount");
      await expect(create({ gap: 0 })).to.be.revertedWithCustomError(ff, "InvalidGap");
      await expect(create({ gap: 7 * DAY })).to.be.revertedWithCustomError(ff, "InvalidGap"); // gap == end-start
      const now = await time.latest();
      await expect(create({ start: now + 100, end: now + 100 })).to.be.revertedWithCustomError(ff, "InvalidWindow");
      await expect(create({ start: now - 2 * DAY, end: now - DAY })).to.be.revertedWithCustomError(ff, "InvalidWindow");
      await expect(create({ a1: 0n })).to.be.revertedWithCustomError(ff, "InvalidTiers");
      await expect(create({ a2: 0n })).to.be.revertedWithCustomError(ff, "InvalidTiers");
      await expect(create({ t1: 0 })).to.be.revertedWithCustomError(ff, "InvalidTiers");
      await expect(create({ t1: 3, t2: 3 })).to.be.revertedWithCustomError(ff, "InvalidTiers");
      await expect(create({ t1: 4, t2: 3 })).to.be.revertedWithCustomError(ff, "InvalidTiers");
      await expect(create({ t2: 6 })).to.be.revertedWithCustomError(ff, "InvalidTiers"); // > roster size
    });
    it("reverts without approval / balance and leaves no programme", async () => {
      await token.connect(funder).approve(await ff.getAddress(), 0);
      await expect(create()).to.be.reverted;
      expect(await ff.programCount()).to.equal(0);
    });
    it("rejects a fee-on-transfer token deposit (balance delta check)", async () => {
      const fee = await (await ethers.getContractFactory("MockFeeToken")).deploy() as MockFeeToken;
      const ff2 = await (await ethers.getContractFactory("Footfall")).deploy(await fee.getAddress());
      await fee.setFeeBps(100);
      await fee.mint(funder.address, U(100));
      await fee.connect(funder).approve(await ff2.getAddress(), ethers.MaxUint256);
      const now = await time.latest();
      await expect(ff2.createProgram(
        { beneficiary: builder.address, start: now, end: now + 7 * DAY, minGap: DAY, minAmount: MIN },
        m.map((x) => x.address), [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }],
      )).to.be.revertedWithCustomError(ff2, "UnexpectedDepositReceived");
    });
    it("constructor rejects zero token", async () => {
      await expect((await ethers.getContractFactory("Footfall")).deploy(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(ff, "ZeroAddress");
    });
  });

  describe("createInvoice", () => {
    it("enrolled merchant creates invoice with monotonic ids", async () => {
      const { id } = await create();
      await expect(ff.connect(m[0]).createInvoice(id, U(1), REF))
        .to.emit(ff, "InvoiceCreated").withArgs(id, 1, m[0].address, U(1), REF);
      await ff.connect(m[1]).createInvoice(id, U(2), REF);
      const i2 = await ff.getInvoice(id, 2);
      expect(i2.merchant).to.equal(m[1].address);
      expect(i2.amount).to.equal(U(2));
      expect(i2.paid).to.equal(false);
    });
    it("unapproved wallet reverts and count is unchanged", async () => {
      const { id } = await create();
      for (const w of [outsider, builder, funder, c[0]]) {
        await expect(ff.connect(w).createInvoice(id, U(1), REF)).to.be.revertedWithCustomError(ff, "WalletNotEnrolled");
      }
      expect((await ff.getProgram(id)).invoiceCount).to.equal(0);
      expect((await ff.getProgram(id)).activatedCount).to.equal(0);
    });
    it("rejects zero / below-minimum amounts and unknown programme", async () => {
      const { id } = await create();
      await expect(ff.connect(m[0]).createInvoice(id, 0, REF)).to.be.revertedWithCustomError(ff, "AmountBelowMinimum");
      await expect(ff.connect(m[0]).createInvoice(id, MIN - 1n, REF)).to.be.revertedWithCustomError(ff, "AmountBelowMinimum");
      await ff.connect(m[0]).createInvoice(id, MIN, REF); // exact minimum ok
      await expect(ff.connect(m[0]).createInvoice(99, MIN, REF)).to.be.revertedWithCustomError(ff, "UnknownProgram");
      await expect(ff.connect(m[0]).createInvoice(0, MIN, REF)).to.be.revertedWithCustomError(ff, "UnknownProgram");
    });
    it("window boundaries: start inclusive, end exclusive", async () => {
      const now = await time.latest();
      const start = now + 1000, end = start + 7 * DAY;
      const { id } = await create({ start, end });
      await expect(ff.connect(m[0]).createInvoice(id, MIN, REF)).to.be.revertedWithCustomError(ff, "ProgramNotActive");
      await time.setNextBlockTimestamp(start);
      await ff.connect(m[0]).createInvoice(id, MIN, REF); // exactly at start
      await time.setNextBlockTimestamp(end - 1);
      await ff.connect(m[0]).createInvoice(id, MIN, REF); // last valid second
      await time.setNextBlockTimestamp(end);
      await expect(ff.connect(m[0]).createInvoice(id, MIN, REF)).to.be.revertedWithCustomError(ff, "ProgramNotActive");
    });
  });

  describe("payInvoice & activation", () => {
    it("settles directly to the merchant with exact amount and records receipt", async () => {
      const { id } = await create();
      const inv = await invoice(id, m[1], U(3));
      const before = await token.balanceOf(m[1].address);
      await expect(pay(id, inv, c[0])).to.emit(ff, "InvoicePaid").withArgs(id, inv, m[1].address, c[0].address, U(3));
      expect((await token.balanceOf(m[1].address)) - before).to.equal(U(3));
      const i = await ff.getInvoice(id, inv);
      expect(i.paid).to.equal(true);
      expect(i.payer).to.equal(c[0].address);
      expect(i.paidAt).to.equal(await time.latest());
      const mm = await ff.getMerchant(id, m[1].address);
      expect(mm.firstPaidAt).to.equal(i.paidAt);
      expect(mm.firstInvoiceId).to.equal(inv);
      expect(mm.activated).to.equal(false);
    });
    it("repeated payment of the same invoice reverts", async () => {
      const { id } = await create();
      const inv = await invoice(id, m[1]);
      await pay(id, inv, c[0]);
      await expect(pay(id, inv, c[1])).to.be.revertedWithCustomError(ff, "InvoiceAlreadyPaid");
    });
    it("unknown invoice / programme reverts", async () => {
      const { id } = await create();
      await expect(pay(id, 1n, c[0])).to.be.revertedWithCustomError(ff, "InvoiceNotFound");
      await expect(pay(77n, 1n, c[0])).to.be.revertedWithCustomError(ff, "UnknownProgram");
    });
    it("excludes self, funder, beneficiary and any enrolled wallet as payer", async () => {
      const { id } = await create();
      const inv = await invoice(id, m[1]);
      await expect(pay(id, inv, m[1])).to.be.revertedWithCustomError(ff, "PayerNotEligible"); // self
      await expect(pay(id, inv, m[0])).to.be.revertedWithCustomError(ff, "PayerNotEligible"); // other enrolled
      await expect(pay(id, inv, funder)).to.be.revertedWithCustomError(ff, "PayerNotEligible");
      await expect(pay(id, inv, builder)).to.be.revertedWithCustomError(ff, "PayerNotEligible");
      await pay(id, inv, c[0]); // an ordinary customer works
    });
    it("failed approval / insufficient balance reverts and rolls back state", async () => {
      const { id } = await create();
      const inv = await invoice(id, m[1]);
      await token.connect(c[0]).approve(await ff.getAddress(), 0);
      await expect(pay(id, inv, c[0])).to.be.reverted;
      expect((await ff.getInvoice(id, inv)).paid).to.equal(false);
      expect((await ff.getMerchant(id, m[1].address)).firstPaidAt).to.equal(0);
      // outsider has no tokens
      await token.connect(outsider).approve(await ff.getAddress(), ethers.MaxUint256);
      await expect(pay(id, inv, outsider)).to.be.reverted;
      expect((await ff.getInvoice(id, inv)).paid).to.equal(false);
    });
    it("wrong amount received (fee turned on after funding) reverts and rolls back", async () => {
      const fee = await (await ethers.getContractFactory("MockFeeToken")).deploy() as MockFeeToken;
      const ff2 = await (await ethers.getContractFactory("Footfall")).deploy(await fee.getAddress());
      await fee.mint(funder.address, U(100));
      await fee.mint(c[0].address, U(100));
      await fee.connect(funder).approve(await ff2.getAddress(), ethers.MaxUint256);
      await fee.connect(c[0]).approve(await ff2.getAddress(), ethers.MaxUint256);
      const now = await time.latest();
      await ff2.createProgram(
        { beneficiary: builder.address, start: now, end: now + 7 * DAY, minGap: DAY, minAmount: MIN },
        m.map((x) => x.address), [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }],
      );
      await ff2.connect(m[1]).createInvoice(1, U(1), REF);
      await fee.setFeeBps(100);
      await expect(ff2.connect(c[0]).payInvoice(1, 1)).to.be.revertedWithCustomError(ff2, "UnexpectedAmountReceived");
      expect((await ff2.getInvoice(1, 1)).paid).to.equal(false);
      expect((await ff2.getMerchant(1, m[1].address)).firstPaidAt).to.equal(0);
    });
    it("early repeat does not activate; later payment after the interval does", async () => {
      const { id } = await create();
      const i1 = await invoice(id, m[1]);
      await pay(id, i1, c[0]);
      const first = (await ff.getMerchant(id, m[1].address)).firstPaidAt;
      const i2 = await invoice(id, m[1]);
      await time.increase(DAY - 100);
      await pay(id, i2, c[0]); // early
      let mm = await ff.getMerchant(id, m[1].address);
      expect(mm.activated).to.equal(false);
      expect((await ff.getProgram(id)).activatedCount).to.equal(0);
      expect(mm.firstPaidAt).to.equal(first); // first payment unchanged
      const i3 = await invoice(id, m[1]);
      await time.increase(200);
      await expect(pay(id, i3, c[0])).to.emit(ff, "MerchantActivated")
        .withArgs(id, m[1].address, i1, i3, 1);
      mm = await ff.getMerchant(id, m[1].address);
      expect(mm.activated).to.equal(true);
      expect(mm.activationInvoiceId).to.equal(i3);
    });
    it("exact repeat boundary (firstPaidAt + minGap) activates", async () => {
      const { id } = await create();
      const i1 = await invoice(id, m[1]);
      const i2 = await invoice(id, m[1]);
      const i3 = await invoice(id, m[1]);
      await pay(id, i1, c[0]);
      const first = (await ff.getMerchant(id, m[1].address)).firstPaidAt;
      await time.setNextBlockTimestamp(first + BigInt(DAY) - 1n);
      await pay(id, i2, c[0]);
      expect((await ff.getMerchant(id, m[1].address)).activated).to.equal(false); // 1s short
      await time.setNextBlockTimestamp(first + BigInt(DAY));
      await pay(id, i3, c[0]);
      expect((await ff.getMerchant(id, m[1].address)).activated).to.equal(true); // exactly at boundary
    });
    it("ten extra payments by one wallet never exceed one activation", async () => {
      const { id } = await create();
      await activate(id, m[1]);
      expect((await ff.getProgram(id)).activatedCount).to.equal(1);
      for (let i = 0; i < 10; i++) {
        const inv = await invoice(id, m[1]);
        await pay(id, inv, c[1]);
      }
      expect((await ff.getProgram(id)).activatedCount).to.equal(1);
      expect(await ff.tierState(id, 1)).to.equal(TS.UNMET);
    });
    it("last valid second accepts payment; from the end onward invoices cannot be created", async () => {
      const now = await time.latest();
      const { id } = await create({ start: now, end: now + 2 * DAY });
      const inv = await invoice(id, m[1]);
      await time.setNextBlockTimestamp(now + 2 * DAY - 1);
      await pay(id, inv, c[0]);
      expect((await ff.getInvoice(id, inv)).paid).to.equal(true);
      await time.setNextBlockTimestamp(now + 2 * DAY + 5);
      await expect(ff.connect(m[1]).createInvoice(id, MIN, REF)).to.be.revertedWithCustomError(ff, "ProgramNotActive");
    });
    it("unpaid invoice cannot be paid after the end", async () => {
      const now = await time.latest();
      const { id } = await create({ start: now, end: now + 2 * DAY, gap: DAY });
      const inv = await invoice(id, m[1]);
      await time.increaseTo(now + 2 * DAY);
      await expect(pay(id, inv, c[0])).to.be.revertedWithCustomError(ff, "ProgramNotActive");
    });
    it("invoice of one programme cannot be paid through another", async () => {
      const a = await create();
      const b = await create();
      const inv = await invoice(a.id, m[1]);
      await expect(pay(b.id, inv, c[0])).to.be.revertedWithCustomError(ff, "InvoiceNotFound");
    });
    it("direct token transfer outside the checkout never counts", async () => {
      const { id } = await create();
      await token.connect(c[0]).transfer(m[1].address, U(10));
      await time.increase(DAY * 2);
      await token.connect(c[0]).transfer(m[1].address, U(10));
      expect((await ff.getMerchant(id, m[1].address)).firstPaidAt).to.equal(0);
      expect((await ff.getProgram(id)).activatedCount).to.equal(0);
    });
  });

  describe("tiers, claim and refund", () => {
    it("two activations earn tier 1 only; anyone can claim to the fixed beneficiary", async () => {
      const { id } = await create();
      await activate(id, m[1]);
      expect(await ff.tierState(id, 1)).to.equal(TS.UNMET);
      await activate(id, m[2]);
      expect(await ff.tierState(id, 1)).to.equal(TS.EARNED);
      expect(await ff.tierState(id, 2)).to.equal(TS.UNMET);
      let e = await ff.escrow(id);
      expect(e.earned).to.equal(U(5));
      expect(e.locked).to.equal(U(20));

      const before = await token.balanceOf(builder.address);
      await expect(ff.connect(outsider).claim(id, 1)).to.emit(ff, "Claimed").withArgs(id, 1, builder.address, U(5));
      expect((await token.balanceOf(builder.address)) - before).to.equal(U(5));
      expect(await ff.tierState(id, 1)).to.equal(TS.CLAIMED);
      e = await ff.escrow(id);
      expect(e.claimed).to.equal(U(5));
      expect(e.remaining).to.equal(U(20));
    });
    it("emits TierEarned on the crossing activation only", async () => {
      const { id } = await create();
      await activate(id, m[1]);
      const i1 = await invoice(id, m[2]);
      await pay(id, i1, c[0]);
      await time.increase(DAY);
      const i2 = await invoice(id, m[2]);
      await expect(pay(id, i2, c[0])).to.emit(ff, "TierEarned").withArgs(id, 1, 2);
    });
    it("claim before earned reverts; claim twice reverts; bad tier reverts", async () => {
      const { id } = await create();
      await expect(ff.claim(id, 1)).to.be.revertedWithCustomError(ff, "TierNotEarned");
      await expect(ff.claim(id, 2)).to.be.revertedWithCustomError(ff, "TierNotEarned");
      await expect(ff.claim(id, 0)).to.be.revertedWithCustomError(ff, "InvalidTier");
      await expect(ff.claim(id, 3)).to.be.revertedWithCustomError(ff, "InvalidTier");
      await expect(ff.claim(88, 1)).to.be.revertedWithCustomError(ff, "UnknownProgram");
      await activate(id, m[1]); await activate(id, m[2]);
      await ff.claim(id, 1);
      await expect(ff.claim(id, 1)).to.be.revertedWithCustomError(ff, "TierNotEarned");
    });
    it("a later activation can earn both tiers when thresholds are consecutive-skipping; tier 2 earned at 4", async () => {
      const { id } = await create();
      for (const w of m.slice(1)) await activate(id, w); // 4 activations
      expect(await ff.tierState(id, 1)).to.equal(TS.EARNED);
      expect(await ff.tierState(id, 2)).to.equal(TS.EARNED);
      await ff.claim(id, 1); await ff.claim(id, 2);
      expect((await ff.escrow(id)).remaining).to.equal(0);
      expect(await token.balanceOf(await ff.getAddress())).to.equal(0);
    });
    it("claim after the end is allowed if earned", async () => {
      const { id, policy } = await create();
      await activate(id, m[1]); await activate(id, m[2]);
      await time.increaseTo(policy.end + 10);
      await ff.claim(id, 1);
      expect(await ff.tierState(id, 1)).to.equal(TS.CLAIMED);
    });
    it("refund: before the end reverts; after the end only unmet tiers; earned tier cannot be refunded", async () => {
      const { id, policy } = await create();
      await activate(id, m[1]); await activate(id, m[2]); // tier 1 earned, tier 2 unmet
      await expect(ff.refund(id, 2)).to.be.revertedWithCustomError(ff, "ProgramNotEnded");
      await time.increaseTo(policy.end);
      await expect(ff.refund(id, 1)).to.be.revertedWithCustomError(ff, "TierNotUnmet"); // earned
      const before = await token.balanceOf(funder.address);
      await expect(ff.connect(outsider).refund(id, 2)).to.emit(ff, "Refunded").withArgs(id, 2, funder.address, U(20));
      expect((await token.balanceOf(funder.address)) - before).to.equal(U(20));
      await expect(ff.refund(id, 2)).to.be.revertedWithCustomError(ff, "TierNotUnmet");
      await expect(ff.claim(id, 2)).to.be.revertedWithCustomError(ff, "TierNotEarned"); // refunded can't be claimed
      expect(await ff.tierState(id, 2)).to.equal(TS.REFUNDED);
      await ff.claim(id, 1); // earned 5 still claimable
      expect((await ff.escrow(id)).remaining).to.equal(0);
    });
    it("escrow view splits the deposit into earned, locked, claimed and refunded across both tiers", async () => {
      const { id } = await create(); // tier 1: 2 wallets for 5, tier 2: 4 wallets for 20
      const shape = async () => { const e = await ff.escrow(id); return [e.deposited, e.earned, e.locked, e.claimed, e.refunded, e.remaining]; };
      expect(await shape()).to.deep.equal([U(25), 0n, U(25), 0n, 0n, U(25)]);
      for (const w of [m[0], m[1]]) await activate(id, w);
      expect(await shape()).to.deep.equal([U(25), U(5), U(20), 0n, 0n, U(25)]); // tier 1 earned, tier 2 locked
      for (const w of [m[2], m[3]]) await activate(id, w);
      expect(await shape()).to.deep.equal([U(25), U(25), 0n, 0n, 0n, U(25)]); // both earned
      await ff.claim(id, 1);
      expect(await shape()).to.deep.equal([U(25), U(20), 0n, U(5), 0n, U(20)]);
    });
    it("programme with no activity: both tiers refundable after end", async () => {
      const { id, policy } = await create();
      await time.increaseTo(policy.end);
      await ff.refund(id, 1); await ff.refund(id, 2);
      expect(await token.balanceOf(await ff.getAddress())).to.equal(0);
    });
    it("refund exactly at end boundary: end-1 reverts, end succeeds", async () => {
      const { id, policy } = await create();
      await time.setNextBlockTimestamp(policy.end - 1);
      await expect(ff.refund(id, 1)).to.be.revertedWithCustomError(ff, "ProgramNotEnded");
      await time.setNextBlockTimestamp(policy.end);
      await ff.refund(id, 1);
    });
    it("claims and refunds across two programmes are independent", async () => {
      const a = await create();
      const b = await create({ beneficiary: outsider.address });
      await activate(a.id, m[1]); await activate(a.id, m[2]);
      await ff.claim(a.id, 1);
      expect(await ff.tierState(b.id, 1)).to.equal(TS.UNMET);
      await expect(ff.claim(b.id, 1)).to.be.revertedWithCustomError(ff, "TierNotEarned");
      expect(await token.balanceOf(await ff.getAddress())).to.equal(U(45)); // 50 deposited - 5 paid
      await time.increaseTo(b.policy.end);
      await ff.refund(b.id, 1); await ff.refund(b.id, 2);
      expect(await token.balanceOf(await ff.getAddress())).to.equal(U(20)); // programme A tier 2 still escrowed
      expect(await ff.totalOpenLiabilities()).to.equal(U(20));
    });
  });

  describe("invariants", () => {
    it("activatedCount <= rosterSize, payouts <= deposit, liabilities <= balance across a full run", async () => {
      const { id, policy } = await create();
      for (const w of m) await activate(id, w);
      const p = await ff.getProgram(id);
      expect(p.activatedCount).to.equal(5);
      expect(p.activatedCount).to.be.lte(p.rosterSize);
      // extra payments cannot push the count beyond roster size
      for (const w of m) {
        const inv = await invoice(id, w);
        await pay(id, inv, c[2]);
      }
      expect((await ff.getProgram(id)).activatedCount).to.equal(5);
      await ff.claim(id, 1); await ff.claim(id, 2);
      await time.increaseTo(policy.end);
      const e = await ff.escrow(id);
      expect(e.claimed + e.refunded).to.be.lte(e.deposited);
      expect(await ff.totalOpenLiabilities()).to.be.lte(await token.balanceOf(await ff.getAddress()));
    });
    it("sum of open liabilities never exceeds contract balance while escrowed", async () => {
      const a = await create();
      const b = await create();
      expect(await ff.totalOpenLiabilities()).to.equal(U(50));
      expect(await token.balanceOf(await ff.getAddress())).to.equal(U(50));
      await activate(a.id, m[1]); await activate(a.id, m[2]);
      await ff.claim(a.id, 1);
      expect(await ff.totalOpenLiabilities()).to.be.lte(await token.balanceOf(await ff.getAddress()));
      await time.increaseTo(b.policy.end);
      await ff.refund(b.id, 1);
      expect(await ff.totalOpenLiabilities()).to.be.lte(await token.balanceOf(await ff.getAddress()));
    });
    it("no admin surface: contract exposes no owner / upgrade / withdraw functions", async () => {
      const names = ff.interface.fragments.filter((f) => f.type === "function").map((f: any) => f.name);
      for (const banned of ["owner", "transferOwnership", "upgradeTo", "withdraw", "setToken", "setRoster"]) {
        expect(names).to.not.include(banned);
      }
    });
  });

  describe("hostile token / reentrancy", () => {
    async function hostile() {
      const evil = await (await ethers.getContractFactory("MockReentrantToken")).deploy() as MockReentrantToken;
      const f = await (await ethers.getContractFactory("Footfall")).deploy(await evil.getAddress());
      await evil.mint(funder.address, U(100));
      await evil.mint(c[0].address, U(100));
      await evil.connect(funder).approve(await f.getAddress(), ethers.MaxUint256);
      await evil.connect(c[0]).approve(await f.getAddress(), ethers.MaxUint256);
      const now = await time.latest();
      await f.createProgram(
        { beneficiary: builder.address, start: now, end: now + 7 * DAY, minGap: DAY, minAmount: MIN },
        m.map((x) => x.address), [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }],
      );
      return { evil, f };
    }
    it("re-entering payInvoice from the token during payment fails and the payment still settles once", async () => {
      const { evil, f } = await hostile();
      await f.connect(m[1]).createInvoice(1, MIN, REF);
      await f.connect(m[1]).createInvoice(1, MIN, REF);
      await evil.arm(await f.getAddress(), f.interface.encodeFunctionData("payInvoice", [1, 2]));
      await f.connect(c[0]).payInvoice(1, 1);
      expect(await evil.attacked()).to.equal(true);
      expect(await evil.attackSucceeded()).to.equal(false);
      expect((await f.getInvoice(1, 2)).paid).to.equal(false);
      expect((await f.getInvoice(1, 1)).paid).to.equal(true);
    });
    it("re-entering createInvoice / claim / refund during payment fails", async () => {
      const { evil, f } = await hostile();
      for (const data of [
        f.interface.encodeFunctionData("createInvoice", [1, MIN, REF]),
        f.interface.encodeFunctionData("claim", [1, 1]),
        f.interface.encodeFunctionData("refund", [1, 1]),
      ]) {
        await f.connect(m[1]).createInvoice(1, MIN, REF);
        const inv = (await f.getProgram(1)).invoiceCount;
        await evil.arm(await f.getAddress(), data);
        await f.connect(c[0]).payInvoice(1, inv);
        expect(await evil.attacked()).to.equal(true);
        expect(await evil.attackSucceeded()).to.equal(false);
      }
    });
    it("re-entering during claim payout fails and tier is claimed exactly once", async () => {
      const { evil, f } = await hostile();
      for (const w of [m[1], m[2]]) {
        await f.connect(w).createInvoice(1, MIN, REF);
        await f.connect(c[0]).payInvoice(1, (await f.getProgram(1)).invoiceCount);
      }
      await time.increase(DAY);
      for (const w of [m[1], m[2]]) {
        await f.connect(w).createInvoice(1, MIN, REF);
        await f.connect(c[0]).payInvoice(1, (await f.getProgram(1)).invoiceCount);
      }
      expect(await f.tierState(1, 1)).to.equal(TS.EARNED);
      await evil.arm(await f.getAddress(), f.interface.encodeFunctionData("claim", [1, 1]));
      await f.claim(1, 1);
      expect(await evil.attacked()).to.equal(true);
      expect(await evil.attackSucceeded()).to.equal(false);
      expect(await evil.balanceOf(builder.address)).to.equal(U(5));
    });
  });

  describe("hostile token during funding", () => {
    it("re-entering createProgram while the deposit is being pulled fails, and exactly one programme is created", async () => {
      const evil = await (await ethers.getContractFactory("MockReentrantToken")).deploy() as MockReentrantToken;
      const f = await (await ethers.getContractFactory("Footfall")).deploy(await evil.getAddress());
      await evil.mint(funder.address, U(100));
      await evil.connect(funder).approve(await f.getAddress(), ethers.MaxUint256);
      const now = await time.latest();
      const policy = { beneficiary: builder.address, start: now, end: now + 7 * DAY, minGap: DAY, minAmount: MIN };
      const roster = m.map((x) => x.address);
      const tiers: [{ threshold: number; amount: bigint }, { threshold: number; amount: bigint }] = [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }];
      await evil.arm(await f.getAddress(), f.interface.encodeFunctionData("createProgram", [policy, roster, tiers]));
      await f.createProgram(policy, roster, tiers);
      expect(await evil.attacked()).to.equal(true);
      expect(await evil.attackSucceeded()).to.equal(false);
      expect(await f.programCount()).to.equal(1n);
      expect(await f.totalOpenLiabilities()).to.equal(U(25));
    });
  });

  describe("views", () => {
    it("reports roster, enrolment, activity and unknown programme", async () => {
      const { id } = await create();
      expect(await ff.getRoster(id)).to.deep.equal(m.map((x) => x.address));
      expect(await ff.isEnrolled(id, m[0].address)).to.equal(true);
      expect(await ff.isEnrolled(id, outsider.address)).to.equal(false);
      expect(await ff.isActive(id)).to.equal(true);
      await expect(ff.getProgram(5)).to.be.revertedWithCustomError(ff, "UnknownProgram");
      await expect(ff.escrow(0)).to.be.revertedWithCustomError(ff, "UnknownProgram");
    });
    it("paidCount counts every paid invoice of a merchant, not only the first two", async () => {
      const { id } = await create();
      expect((await ff.getMerchant(id, m[1].address)).paidCount).to.equal(0);
      const i1 = await invoice(id, m[1]);
      await pay(id, i1, c[0]);
      expect((await ff.getMerchant(id, m[1].address)).paidCount).to.equal(1);
      await time.increase(DAY);
      const i2 = await invoice(id, m[1]);
      await pay(id, i2, c[0]);
      expect((await ff.getMerchant(id, m[1].address)).paidCount).to.equal(2); // the activating payment is counted
      const i3 = await invoice(id, m[1]);
      await pay(id, i3, c[1]);
      expect((await ff.getMerchant(id, m[1].address)).paidCount).to.equal(3);
      expect((await ff.getMerchant(id, m[2].address)).paidCount).to.equal(0); // other merchants are untouched
    });
    it("activation receipt IDs resolve to two qualifying paid invoices", async () => {
      const { id } = await create();
      await activate(id, m[1]);
      const mm = await ff.getMerchant(id, m[1].address);
      const a = await ff.getInvoice(id, mm.firstInvoiceId);
      const b = await ff.getInvoice(id, mm.activationInvoiceId);
      expect(a.paid && b.paid).to.equal(true);
      expect(b.paidAt - a.paidAt).to.be.gte(DAY);
      expect(a.amount).to.be.gte(MIN);
    });
  });
});
