import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type { Footfall, MockERC20, MockSmartWallet } from "../typechain-types";

// Organisations fund and receive money through contract wallets: multisigs such as Safe, ERC-4337 accounts. Footfall has no externally
// owned account assumption (no tx.origin, no code-size check, no signature check), and these tests prove it by running a whole programme
// in which every role is played by a contract wallet that can only act by being told to execute a call.
//
// What this does and does not show: it shows compatibility with any contract account at the contract level. It does not show that a
// particular product (Safe) is deployed and working on QIE Mainnet: the canonical Safe contracts are not at their standard addresses there
// (checked with eth_getCode on 28 Nov 2026) and QIE's documentation lists no deployment. See docs/archive/HACKATHON_PHASE_05.md.

const U = (n: number) => ethers.parseUnits(String(n), 6);
const DAY = 86_400;

describe("smart-contract wallets in every role", () => {
  let ff: Footfall, token: MockERC20;
  let owner: Awaited<ReturnType<typeof ethers.getSigners>>[number];
  let wallets: MockSmartWallet[] = [];
  let signers: Awaited<ReturnType<typeof ethers.getSigners>>;
  let funderW: MockSmartWallet, builderW: MockSmartWallet, customerW: MockSmartWallet, merchantWs: MockSmartWallet[];

  const call = async (w: MockSmartWallet, to: string, data: string) => (await (await w.connect(owner).execute(to, 0, data)).wait())!;
  const addr = (w: MockSmartWallet) => w.getAddress();

  before(async () => {
    signers = await ethers.getSigners();
    owner = signers[0];
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    const F = await ethers.getContractFactory("MockSmartWallet");
    for (let i = 0; i < 7; i++) wallets.push(await F.deploy(owner.address));
    [funderW, builderW, customerW, ...merchantWs] = wallets;
    await token.mint(await addr(funderW), U(100));
    await token.mint(await addr(customerW), U(100));
  });

  it("a contract wallet funds a programme: it approves and creates through execute, and the deposit comes from it", async () => {
    const t = await token.getAddress(), f = await ff.getAddress();
    await call(funderW, t, token.interface.encodeFunctionData("approve", [f, U(25)]));
    const now = await time.latest();
    const roster = await Promise.all(merchantWs.map(addr));
    await call(funderW, f, ff.interface.encodeFunctionData("createProgram", [
      { beneficiary: await addr(builderW), start: now, end: now + 7 * DAY, minGap: DAY, minAmount: U(0.5) },
      roster, [{ threshold: 2, amount: U(5) }, { threshold: 4, amount: U(20) }],
    ]));
    expect(await ff.programCount()).to.equal(1n);
    expect(await token.balanceOf(f)).to.equal(U(25));
    expect(await token.balanceOf(await addr(funderW))).to.equal(U(75));
    expect((await ff.getProgram(1)).terms.funder).to.equal(await addr(funderW));
  });

  it("contract wallets are merchants and customers: invoices are created and paid through execute, and merchants receive the exact amount", async () => {
    const t = await token.getAddress(), f = await ff.getAddress();
    const m = merchantWs;
    const pay = async (mw: MockSmartWallet) => {
      await call(mw, f, ff.interface.encodeFunctionData("createInvoice", [1, U(0.5), ethers.ZeroHash]));
      const id = (await ff.getProgram(1)).invoiceCount;
      await call(customerW, t, token.interface.encodeFunctionData("approve", [f, U(0.5)]));
      const before = await token.balanceOf(await addr(mw));
      await call(customerW, f, ff.interface.encodeFunctionData("payInvoice", [1, id]));
      expect(await token.balanceOf(await addr(mw))).to.equal(before + U(0.5));
    };
    await pay(m[0]); await pay(m[1]);
    await time.increase(DAY);
    await pay(m[0]); await pay(m[1]);
    const p = await ff.getProgram(1);
    expect(p.activatedCount).to.equal(2n);
    expect(await ff.tierState(1, 1)).to.equal(1n); // earned
  });

  it("a contract wallet cannot pay as itself where the contract forbids it: the same exclusions apply to contract accounts", async () => {
    const f = await ff.getAddress();
    await call(merchantWs[2], f, ff.interface.encodeFunctionData("createInvoice", [1, U(0.5), ethers.ZeroHash]));
    const id = (await ff.getProgram(1)).invoiceCount;
    // another enrolled merchant (a contract wallet) is refused
    await call(merchantWs[0], await token.getAddress(), token.interface.encodeFunctionData("approve", [f, U(0.5)]));
    let reverted = false;
    try { await call(merchantWs[0], f, ff.interface.encodeFunctionData("payInvoice", [1, id])); } catch { reverted = true; }
    expect(reverted).to.equal(true);
  });

  it("the beneficiary can be a contract wallet: the claim is paid to it, to the cent, and refunds go back to the funding contract wallet", async () => {
    await time.increase(8 * DAY);
    const b = await addr(builderW), fw = await addr(funderW);
    const bBefore = await token.balanceOf(b), fBefore = await token.balanceOf(fw);
    await ff.connect(signers[5]).claim(1, 1);   // anyone may send it
    await ff.connect(signers[5]).refund(1, 2);
    expect(await token.balanceOf(b)).to.equal(bBefore + U(5));
    expect(await token.balanceOf(fw)).to.equal(fBefore + U(20));
    expect(await token.balanceOf(await ff.getAddress())).to.equal(0n);
    expect(await ff.totalOpenLiabilities()).to.equal(0n);
  });
});
