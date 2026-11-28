/**
 * examples/read-evidence.ts is the runnable example the developer page points to, so it is tested like code: a programme is run on the
 * in-process chain through the helper (the same calls the example's page describes), and the example's own function then reads it back
 * with a client that has no wallet. What it prints must equal what the chain holds, in exact base units, for every stage.
 */
import { expect } from "chai";
import { ethers, network } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { createPublicClient, createWalletClient, custom, defineChain, type Address, type PublicClient } from "viem";
import { Footfall as FootfallClient } from "../helper";
import { readEvidence } from "../examples/read-evidence";
import type { Footfall, MockERC20 } from "../typechain-types";

const DAY = 86_400;
const U = (n: number) => BigInt(Math.round(n * 1_000_000));
const local = defineChain({ id: 31337, name: "Hardhat", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } });

describe("examples/read-evidence.ts: reading a programme with no wallet and no key", function () {
  this.timeout(120_000);
  let ff: Footfall, token: MockERC20, contract: Address, pub: PublicClient;
  let funder: Address, builder: Address, customer: Address, merchants: Address[];
  const as = new Map<string, FootfallClient>();
  let id: bigint, startBlock: bigint;
  const paid: Record<string, { first: string; second: string }> = {};

  before(async () => {
    const s = await ethers.getSigners();
    [funder, builder, customer] = s.slice(0, 3).map((x) => x.address as Address);
    merchants = s.slice(3, 6).map((x) => x.address as Address);
    token = await (await ethers.getContractFactory("MockERC20")).deploy();
    ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
    contract = (await ff.getAddress()) as Address;
    for (const a of [funder, customer, ...merchants]) await token.mint(a, U(1000));
    const transport = custom({ request: async ({ method, params }: { method: string; params?: unknown }) => network.provider.request({ method, params: params as never }) });
    pub = createPublicClient({ chain: local, transport }) as PublicClient;
    for (const a of [funder, customer, ...merchants]) as.set(a, new FootfallClient(contract, pub, createWalletClient({ account: a, chain: local, transport })));
    startBlock = await pub.getBlockNumber();

    const now = BigInt(await time.latest());
    const created = await as.get(funder)!.createProgram(
      { beneficiary: builder, start: now - 10n, end: now + BigInt(10 * DAY), minGap: BigInt(DAY), minAmount: U(5) },
      merchants,
      [{ threshold: 2, amount: U(10) }, { threshold: 3, amount: U(20) }],
    );
    id = created.programId;
  });

  /** A merchant is paid once, then (after the interval) a second time. */
  async function pay(m: Address, n: number) {
    const inv = await as.get(m)!.createInvoice(id, U(5 + n));
    const r = await as.get(customer)!.payInvoice(id, inv.invoiceId);
    return { invoiceId: inv.invoiceId, hash: r.hash };
  }

  it("reads a programme nobody has paid into: three wallets, none paid, both tiers unmet, the whole deposit locked", async () => {
    const ev = await readEvidence(pub, contract, id);
    expect(ev.programmeId).to.equal(id.toString());
    expect(ev.rosterSize).to.equal(3);
    expect(ev.activated).to.equal(0);
    expect(ev.merchants.map((m) => m.status)).to.deep.equal(["no payment yet", "no payment yet", "no payment yet"]);
    expect(ev.tiers.map((t) => t.state)).to.deep.equal(["unmet", "unmet"]);
    expect(ev.escrow).to.deep.equal({ deposited: "30000000", earnedAndUnclaimed: "0", lockedForUnearnedTiers: "30000000", claimed: "0", refunded: "0", remaining: "30000000" });
    expect(ev.funder.toLowerCase()).to.equal(funder.toLowerCase());
    expect(ev.beneficiary.toLowerCase()).to.equal(builder.toLowerCase());
    expect(ev.rule).to.deep.equal({ minAmount: "5000000", minGapSeconds: DAY });
    expect(ev.policyHash).to.match(/^0x[0-9a-f]{64}$/);
  });

  it("shows a wallet that has been paid once, with the payment that counted and no activation", async () => {
    const p = await pay(merchants[0], 0);
    paid[merchants[0]] = { first: p.hash, second: "" };
    const ev = await readEvidence(pub, contract, id);
    const m = ev.merchants[0];
    expect(m.status).to.equal("paid once");
    expect(m.paymentsCounted).to.equal(1);
    expect(m.first?.invoiceId).to.equal(p.invoiceId.toString());
    expect(m.first?.amount).to.equal("5000000");
    expect(m.first?.payer.toLowerCase()).to.equal(customer.toLowerCase());
    expect(m.activating).to.equal(undefined);
    expect(m.actualIntervalSeconds).to.equal(undefined);
    expect(m.requiredIntervalSeconds).to.equal(DAY);
  });

  it("an early second payment is counted as a payment but not as the activation", async () => {
    await time.increase(DAY / 2);
    await pay(merchants[0], 1);
    const m = (await readEvidence(pub, contract, id)).merchants[0];
    expect(m.paymentsCounted).to.equal(2);
    expect(m.status).to.equal("paid once");
    expect(m.activating).to.equal(undefined);
  });

  it("after the interval a qualifying payment activates the wallet, and the record holds both payments and the real interval", async () => {
    await time.increase(DAY);
    const p = await pay(merchants[0], 2);
    paid[merchants[0]].second = p.hash;
    const ev = await readEvidence(pub, contract, id);
    const m = ev.merchants[0];
    expect(m.status).to.equal("activated");
    expect(ev.activated).to.equal(1);
    expect(m.activating?.invoiceId).to.equal(p.invoiceId.toString());
    expect(m.activating?.amount).to.equal("7000000");
    expect(m.actualIntervalSeconds).to.be.greaterThanOrEqual(DAY);
    expect(m.actualIntervalSeconds).to.equal((m.activating!.paidAtUnix) - (m.first!.paidAtUnix));
  });

  it("finds the transaction behind each counted payment when it is told where to start looking", async () => {
    const ev = await readEvidence(pub, contract, id, { fromBlock: startBlock });
    const m = ev.merchants[0];
    expect(m.first?.tx).to.equal(paid[merchants[0]].first);
    expect(m.activating?.tx).to.equal(paid[merchants[0]].second);
    // without a starting block it does not guess, and says nothing rather than something false
    expect((await readEvidence(pub, contract, id)).merchants[0].first?.tx).to.equal(undefined);
  });

  it("reports a second activation, the tier it earned, and the money the contract will pay out", async () => {
    await pay(merchants[1], 0);
    await time.increase(DAY + 5);
    await pay(merchants[1], 1);
    const ev = await readEvidence(pub, contract, id);
    expect(ev.activated).to.equal(2);
    expect(ev.tiers[0].state).to.equal("earned");
    expect(ev.tiers[1].state).to.equal("unmet");
    expect(ev.escrow).to.deep.equal({ deposited: "30000000", earnedAndUnclaimed: "10000000", lockedForUnearnedTiers: "20000000", claimed: "0", refunded: "0", remaining: "30000000" });
  });

  it("after the end, a claim and a refund move the money and the example reports it exactly", async () => {
    await time.increase(11 * DAY);
    await as.get(customer)!.claim(id, 1);
    await as.get(customer)!.refund(id, 2);
    const ev = await readEvidence(pub, contract, id);
    expect(ev.window.endedAtReadTime).to.equal(true);
    expect(ev.tiers.map((t) => t.state)).to.deep.equal(["claimed", "refunded"]);
    expect(ev.escrow).to.deep.equal({ deposited: "30000000", earnedAndUnclaimed: "0", lockedForUnearnedTiers: "0", claimed: "10000000", refunded: "20000000", remaining: "0" });
    expect(await token.balanceOf(builder)).to.equal(U(10));
  });

  it("an unknown programme is an error, not an empty record", async () => {
    let failed = false;
    try { await readEvidence(pub, contract, 99n); } catch { failed = true; }
    expect(failed).to.equal(true);
  });
});
