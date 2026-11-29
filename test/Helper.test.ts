/**
 * The helper's error messages and gas limits, which every financial write in the app goes through.
 *
 *   - every error in the contract's own ABI (the library errors it inherits included) has a message a person can act on;
 *   - the settlement token's errors, which are not in that ABI, are recognised by their selector and explained;
 *   - a wallet that declines says so plainly; anything unrecognised is passed through, never invented;
 *   - against a real contract: a customer who holds too little, and one who has not approved, get those words, and nothing is sent;
 *   - gas limits: a floor per function, a buffered estimate above it, never below either.
 */
import { expect } from "chai";
import { ethers, network } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import {
  BaseError, ContractFunctionRevertedError, UserRejectedRequestError, createPublicClient, createWalletClient, custom, defineChain,
  encodeAbiParameters, toFunctionSelector, type Address, type Hex, type PublicClient,
} from "viem";
import { Footfall as FootfallClient, REVERT_MESSAGES, TransactionReverted, bufferGas, explainError, footfallAbi, gasLimitFor } from "../helper";
import type { Footfall, MockERC20 } from "../typechain-types";

const U = (n: number) => BigInt(Math.round(n * 1_000_000));
const DAY = 86_400;
const local = defineChain({ id: 31337, name: "Hardhat", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } });
const ZERO = "0x0000000000000000000000000000000000000000" as Address;

/** What viem raises when a call reverts with data that is not in the ABI it was given: the case for every token and library error. */
function revertedWith(data: Hex) {
  return new ContractFunctionRevertedError({ abi: footfallAbi as never, functionName: "payInvoice", data });
}

describe("helper: messages for what can go wrong, and gas limits", function () {
  this.timeout(120_000);

  describe("the contract's own errors", () => {
    const errors = (footfallAbi as readonly { type: string; name?: string }[]).filter((x) => x.type === "error").map((x) => x.name as string);

    it("has a message for every error in the ABI, library errors included", () => {
      expect(errors.length).to.be.greaterThan(20);
      const missing = errors.filter((n) => !REVERT_MESSAGES[n]);
      expect(missing, `no message for: ${missing.join(", ")}`).to.deep.equal([]);
    });

    it("has no message for an error the contract does not have", () => {
      expect(Object.keys(REVERT_MESSAGES).filter((k) => !errors.includes(k))).to.deep.equal([]);
    });

    it("writes each message as a sentence a person can act on, never as the error's name", () => {
      for (const [name, msg] of Object.entries(REVERT_MESSAGES)) {
        expect(msg, name).to.match(/^[A-Z].{14,}[.]$/);
        expect(msg, name).to.not.equal(name);
        expect(msg, name).to.not.match(/0x[0-9a-f]{8}/i);
      }
    });
  });

  describe("errors that come from the settlement token, matched by selector", () => {
    const addr = encodeAbiParameters([{ type: "address" }], [ZERO]);
    const three = encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint256" }], [ZERO, 1n, 2n]);
    const cases: [string, Hex, RegExp][] = [
      ["ERC20InsufficientBalance(address,uint256,uint256)", `${toFunctionSelector("ERC20InsufficientBalance(address,uint256,uint256)")}${three.slice(2)}` as Hex, /does not hold enough/],
      ["ERC20InsufficientAllowance(address,uint256,uint256)", `${toFunctionSelector("ERC20InsufficientAllowance(address,uint256,uint256)")}${three.slice(2)}` as Hex, /allowance/i],
      ["ERC20InvalidSender(address)", `${toFunctionSelector("ERC20InvalidSender(address)")}${addr.slice(2)}` as Hex, /refused the address/],
      ["ERC20InvalidReceiver(address)", `${toFunctionSelector("ERC20InvalidReceiver(address)")}${addr.slice(2)}` as Hex, /refused the address/],
      ["ERC20InvalidApprover(address)", `${toFunctionSelector("ERC20InvalidApprover(address)")}${addr.slice(2)}` as Hex, /refused the address/],
      ["ERC20InvalidSpender(address)", `${toFunctionSelector("ERC20InvalidSpender(address)")}${addr.slice(2)}` as Hex, /refused the address/],
    ];
    for (const [sig, data, re] of cases) {
      it(`explains ${sig}`, () => {
        const msg = explainError(revertedWith(data));
        expect(msg).to.match(re);
        expect(msg).to.not.match(/signature|0x[0-9a-f]{8}/i);
        expect(msg).to.match(/nothing (was sent|moved)/i);
      });
    }

    it("leaves a selector it does not know as viem describes it, instead of guessing", () => {
      const msg = explainError(revertedWith("0xdeadbeef"));
      expect(msg).to.not.match(/does not hold|allowance|declined/i);
      expect(msg.length).to.be.greaterThan(0);
    });
  });

  describe("what the wallet and the network can do", () => {
    it("tells a person who declined in their wallet that nothing was sent", () => {
      const msg = explainError(new UserRejectedRequestError(new Error("User rejected the request.")));
      expect(msg).to.match(/declined/);
      expect(msg).to.match(/nothing was sent/i);
    });

    it("treats a bare EIP-1193 rejection (code 4001) the same way", () => {
      const e = new BaseError("rejected", { cause: Object.assign(new Error("denied"), { code: 4001 }) });
      expect(explainError(e)).to.match(/declined/);
    });

    it("says a mined failure moved nothing and cost gas", () => {
      const msg = explainError(new TransactionReverted(`0x${"11".repeat(32)}`));
      expect(msg).to.match(/mined but failed/);
      expect(msg).to.match(/nothing moved/);
      expect(msg).to.match(/Gas was spent/);
    });

    it("passes an unrecognised error through as it is, never inventing a reason", () => {
      expect(explainError(new Error("something odd"))).to.equal("something odd");
      expect(explainError("plain text")).to.equal("plain text");
    });
  });

  describe("gas limits", () => {
    it("buffers an estimate by half and a margin", () => {
      expect(bufferGas(100_000n)).to.equal(200_000n);
      expect(bufferGas(0n)).to.equal(50_000n);
    });

    it("never goes below the per-function floor, however small the estimate", () => {
      expect(gasLimitFor("approve", 1n)).to.equal(150_000n);
      expect(gasLimitFor("createInvoice", 1n)).to.equal(300_000n);
      expect(gasLimitFor("payInvoice", 1n)).to.equal(600_000n);
      expect(gasLimitFor("claim", 1n)).to.equal(300_000n);
      expect(gasLimitFor("refund", 1n)).to.equal(300_000n);
      expect(gasLimitFor("somethingNew", 1n)).to.equal(300_000n);
    });

    it("sizes the programme floor by the roster", () => {
      expect(gasLimitFor("createProgram", 1n, 3)).to.equal(700_000n);
      expect(gasLimitFor("createProgram", 1n, 50)).to.equal(5_400_000n);
    });

    it("never goes below the buffered estimate either", () => {
      expect(gasLimitFor("payInvoice", 2_000_000n)).to.equal(bufferGas(2_000_000n));
      expect(gasLimitFor("createProgram", 9_000_000n, 3)).to.equal(bufferGas(9_000_000n));
    });
  });

  describe("against a real contract: a payment that cannot succeed is refused before anything is sent", () => {
    let ff: Footfall, token: MockERC20, contract: Address, pub: PublicClient;
    let id: bigint, invoice: bigint, merchant: Address, customer: Address, broke: Address;

    before(async () => {
      const s = await ethers.getSigners();
      const funder = s[0].address as Address, builder = s[1].address as Address;
      merchant = s[2].address as Address; customer = s[8].address as Address; broke = s[9].address as Address;
      const merchants = s.slice(2, 5).map((x) => x.address as Address);
      token = await (await ethers.getContractFactory("MockERC20")).deploy();
      ff = await (await ethers.getContractFactory("Footfall")).deploy(await token.getAddress());
      contract = (await ff.getAddress()) as Address;
      await token.mint(funder, U(100));
      await token.mint(customer, U(100));
      const transport = custom({
        request: async ({ method, params }: { method: string; params?: unknown }) => {
          try { return await network.provider.request({ method, params: params as never }); }
          catch (e) {
            const err = e as { message?: string; code?: number; data?: { data?: string } | string };
            const data = typeof err.data === "string" ? err.data : err.data?.data;
            throw Object.assign(new Error(err.message ?? "execution reverted"), { code: data ? 3 : err.code, data });
          }
        },
      });
      pub = createPublicClient({ chain: local, transport }) as PublicClient;
      const as = (a: Address) => new FootfallClient(contract, pub, createWalletClient({ account: a, chain: local, transport }));
      const now = await time.latest();
      const made = await as(funder).createProgram(
        { beneficiary: builder, start: BigInt(now), end: BigInt(now + 7 * DAY), minGap: BigInt(DAY), minAmount: U(0.5) },
        merchants, [{ threshold: 2, amount: U(5) }, { threshold: 3, amount: U(10) }],
      );
      id = made.programId;
      invoice = (await as(merchant).createInvoice(id, U(0.5))).invoiceId;
    });

    const simulatePay = (account: Address) =>
      pub.simulateContract({ address: contract, abi: footfallAbi, functionName: "payInvoice", args: [id, invoice], account } as never);
    const refusal = async (account: Address) => { try { await simulatePay(account); return "no error"; } catch (e) { return explainError(e); } };

    it("a customer who has not approved the token is told so", async () => {
      expect(await token.allowance(customer, contract)).to.equal(0n);
      expect(await refusal(customer)).to.match(/allowance/i);
    });

    it("a customer who has approved but holds too little is told that, in plain words", async () => {
      // `broke` holds nothing but approves; the contract's transfer is refused by the token
      await token.connect(await ethers.getSigner(broke)).approve(contract, U(0.5));
      const msg = await refusal(broke);
      expect(msg).to.match(/does not hold enough/);
      expect(msg).to.not.match(/signature|0x[0-9a-f]{8}/i);
    });

    it("sends nothing in either case: the invoice is still unpaid and no balance moved", async () => {
      const before = await token.balanceOf(contract);
      await refusal(customer); await refusal(broke);
      expect(await token.balanceOf(contract)).to.equal(before);
      expect(await token.balanceOf(merchant)).to.equal(0n);
    });
  });
});
