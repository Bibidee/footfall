/**
 * Footfall integration helper (viem). Small by design: no custom backend, no authority.
 * Every write is simulated first so a call that would revert is caught before anything is sent.
 */
import {
  BaseError,
  ContractFunctionRevertedError,
  erc20Abi,
  getAbiItem,
  pad,
  parseEventLogs,
  toFunctionSelector,
  toHex,
  UserRejectedRequestError,
  type Address,
  type ContractFunctionReturnType,
  type Hash,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { footfallAbi } from "./abi";

export { footfallAbi } from "./abi";
export { qieMainnet, QUSDC_ADDRESS } from "./chain";

/** eth_getLogs on QIE's public RPC works at 10,000 blocks and fails at 50,000 (measured, see docs). */
/** Optional block to read contract state at (omit for the latest state). */
export type ReadAt = { blockNumber?: bigint };
type FF = typeof footfallAbi;
type ProgramView = ContractFunctionReturnType<FF, "view", "getProgram">;
type InvoiceView = ContractFunctionReturnType<FF, "view", "getInvoice">;
type MerchantView = ContractFunctionReturnType<FF, "view", "getMerchant">;

export const MAX_LOG_RANGE = 10_000n;

export const TierState = { UNMET: 0, EARNED: 1, CLAIMED: 2, REFUNDED: 3 } as const;

/** Plain-language messages for the contract's custom errors. */
export const REVERT_MESSAGES: Record<string, string> = {
  WalletNotEnrolled: "This wallet is not enrolled in the programme. Switch to an enrolled wallet.",
  ProgramNotActive: "The programme is not active (before its start or after its end). Check the programme window.",
  AmountBelowMinimum: "The amount is below the programme's minimum invoice amount. Raise it.",
  InvoiceNotFound: "No such invoice in this programme.",
  InvoiceAlreadyPaid: "This invoice has already been paid. Ask the merchant for a new one.",
  PayerNotEligible: "This wallet cannot pay: merchants, the funder, the builder and enrolled wallets are excluded. Pay from a customer wallet.",
  UnexpectedAmountReceived: "The token did not deliver the exact amount; payment refused.",
  UnexpectedDepositReceived: "The token did not deliver the exact deposit; programme not created.",
  TierNotEarned: "This tier has not been earned, so there is nothing to claim.",
  ProgramNotEnded: "The programme has not ended yet. Refunds open when it ends.",
  TierNotUnmet: "This tier is not refundable (it was earned, claimed or already refunded).",
  UnknownProgram: "Unknown programme.",
  InvalidTier: "Tier must be 1 or 2.",
  DuplicateRosterEntry: "The roster contains a duplicate wallet.",
  RosterEntryInvalid: "The roster contains a zero address, the funder or the beneficiary.",
  RosterSizeOutOfRange: "The roster must contain between 3 and 50 wallets.",
  InvalidWindow: "The programme window is invalid (end must be after start and in the future).",
  InvalidGap: "The repeat interval must be positive and shorter than the programme window.",
  InvalidMinAmount: "The minimum amount must be positive.",
  InvalidTiers: "Tier thresholds must be strictly increasing, within the roster size, with positive rewards.",
  FunderIsBeneficiary: "The funder and beneficiary must be different addresses.",
  ZeroAddress: "A required address is zero.",
  // Errors of the libraries the contract uses (OpenZeppelin). They are in its ABI, so they are named, but they are not its own rules.
  ReentrancyGuardReentrantCall: "The contract refused a call made from inside another call. Nothing moved. Send the transaction again on its own.",
  SafeERC20FailedOperation: "The settlement token refused the transfer. Nothing moved. Check your token balance and the token's page on the explorer.",
};

/**
 * Errors the settlement token raises itself (OpenZeppelin's ERC-20 custom errors, which QUSDC uses). The contract's transfer bubbles them up
 * unchanged, so they are not in its ABI and the wallet library can only show their 4-byte selector. They are matched by that selector.
 */
const TOKEN_ERRORS: Record<string, string> = {
  [toFunctionSelector("ERC20InsufficientBalance(address,uint256,uint256)")]: "This wallet does not hold enough of the settlement token for this. Nothing was sent. Get more tokens, then try again.",
  [toFunctionSelector("ERC20InsufficientAllowance(address,uint256,uint256)")]: "The settlement token's allowance for this contract is lower than the amount. Approve the exact amount first. Nothing was sent.",
  [toFunctionSelector("ERC20InvalidSender(address)")]: "The settlement token refused the address that would send the tokens. Nothing was sent.",
  [toFunctionSelector("ERC20InvalidReceiver(address)")]: "The settlement token refused the address that would receive the tokens. Nothing was sent.",
  [toFunctionSelector("ERC20InvalidApprover(address)")]: "The settlement token refused the address that would approve the spending. Nothing was sent.",
  [toFunctionSelector("ERC20InvalidSpender(address)")]: "The settlement token refused the address that would be allowed to spend. Nothing was sent.",
};

/** Extracts a human-readable reason from a viem error thrown by simulateContract/writeContract. */
export function explainError(err: unknown): string {
  if (err instanceof TransactionReverted) return "The transaction was mined but failed, so nothing moved. Gas was spent. Check the transaction on the explorer for the reason.";
  if (err instanceof BaseError) {
    // The person declined in their wallet: nothing was sent, and that is all they need to know.
    if (err.walk((e) => e instanceof UserRejectedRequestError || (e as { code?: unknown }).code === 4001)) return "You declined the request in your wallet, so nothing was sent.";
    const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name) return REVERT_MESSAGES[name] ?? name;
      const known = reverted.signature ? TOKEN_ERRORS[reverted.signature.toLowerCase()] : undefined;
      if (known) return known;
      if (reverted.reason) return reverted.reason;
    }
    return err.shortMessage;
  }
  return err instanceof Error ? err.message : String(err);
}

/** Called with the transaction hash as soon as it is broadcast (before confirmation). */
export type WriteOpts = { onHash?: (hash: Hash) => void };

/**
 * The transaction was mined and its receipt says it failed. That is a definite outcome: the hash is known, gas was spent and no
 * tokens moved. It is different from not knowing whether a broadcast transaction was mined (a receipt query that fails or times out).
 */
export class TransactionReverted extends Error {
  constructor(readonly hash: Hash) {
    super(`transaction ${hash} reverted`);
    this.name = "TransactionReverted";
  }
}

/**
 * QIE's public RPC under-estimates gas: a QUSDC transfer and Footfall.createProgram both ran out of gas on
 * mainnet with the estimated limit (observed 27 Nov 2026). Unused gas is refunded, so every write carries a
 * generous per-function floor in addition to a buffered estimate.
 */
export const bufferGas = (estimate: bigint) => (estimate * 3n) / 2n + 50_000n;
const GAS_FLOOR: Record<string, bigint> = {
  approve: 150_000n, createInvoice: 300_000n, payInvoice: 600_000n, claim: 300_000n, refund: 300_000n,
};
export const gasLimitFor = (fn: string, estimate: bigint, rosterSize = 0): bigint => {
  const floor = fn === "createProgram" ? 400_000n + 100_000n * BigInt(rosterSize) : GAS_FLOOR[fn] ?? 300_000n;
  const buffered = bufferGas(estimate);
  return buffered > floor ? buffered : floor;
};

export type Policy = { beneficiary: Address; start: bigint; end: bigint; minGap: bigint; minAmount: bigint };
export type Tier = { threshold: number; amount: bigint };

export class Footfall {
  constructor(
    readonly address: Address,
    readonly publicClient: PublicClient,
    readonly walletClient?: WalletClient,
  ) {}

  private wallet(): WalletClient & { account: NonNullable<WalletClient["account"]> } {
    const w = this.walletClient;
    if (!w?.account) throw new Error("a wallet client with an account is required for writes");
    return w as WalletClient & { account: NonNullable<WalletClient["account"]> };
  }

  async token(): Promise<Address> {
    return this.publicClient.readContract({ address: this.address, abi: footfallAbi, functionName: "TOKEN" });
  }

  // ------------------------------------------------------------------ writes

  /** Simulate -> send -> wait. Throws with the contract's custom error if the call would revert. */
  private async write(functionName: string, args: readonly unknown[], opts?: WriteOpts): Promise<{ hash: Hash; receipt: Awaited<ReturnType<PublicClient["waitForTransactionReceipt"]>> }> {
    const w = this.wallet();
    const { request } = await this.publicClient.simulateContract({
      address: this.address,
      abi: footfallAbi,
      functionName: functionName as never,
      args: args as never,
      account: w.account,
    } as never);
    const est = await this.publicClient.estimateContractGas({
      address: this.address, abi: footfallAbi, functionName: functionName as never, args: args as never, account: w.account,
    } as never);
    const hash = await w.writeContract({ ...(request as object), gas: gasLimitFor(functionName, est, functionName === "createProgram" ? (args[1] as unknown[]).length : 0) } as never);
    opts?.onHash?.(hash);
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new TransactionReverted(hash);
    return { hash, receipt };
  }

  /** Approve the settlement token for this contract if the allowance is too low. Returns the tx hash if sent. */
  async ensureAllowance(owner: Address, amount: bigint, opts?: WriteOpts): Promise<Hash | undefined> {
    const token = await this.token();
    const allowance = await this.publicClient.readContract({
      address: token, abi: erc20Abi, functionName: "allowance", args: [owner, this.address],
    });
    if (allowance >= amount) return undefined;
    const w = this.wallet();
    const { request } = await this.publicClient.simulateContract({
      address: token, abi: erc20Abi, functionName: "approve", args: [this.address, amount], account: w.account,
    });
    const est = await this.publicClient.estimateContractGas({
      address: token, abi: erc20Abi, functionName: "approve", args: [this.address, amount], account: w.account,
    });
    const hash = await w.writeContract({ ...request, gas: gasLimitFor("approve", est) });
    opts?.onHash?.(hash);
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new TransactionReverted(hash);
    return hash;
  }

  /**
   * Sets this contract's allowance on the settlement token back to zero. Use it after an approval that was not followed by the
   * action it was for (for example a programme that could not be created). Footfall has no authority over the allowance: it is the
   * token's own approve(), so this is the standard way to withdraw a permission and works for any ERC-20.
   */
  async revokeAllowance(opts?: WriteOpts): Promise<Hash> {
    const token = await this.token();
    const w = this.wallet();
    const { request } = await this.publicClient.simulateContract({
      address: token, abi: erc20Abi, functionName: "approve", args: [this.address, 0n], account: w.account,
    });
    const est = await this.publicClient.estimateContractGas({
      address: token, abi: erc20Abi, functionName: "approve", args: [this.address, 0n], account: w.account,
    });
    const hash = await w.writeContract({ ...request, gas: gasLimitFor("approve", est) });
    opts?.onHash?.(hash);
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new TransactionReverted(hash);
    return hash;
  }

  async createProgram(policy: Policy, roster: Address[], tiers: [Tier, Tier], opts?: WriteOpts) {
    const w = this.wallet();
    await this.ensureAllowance(w.account.address, tiers[0].amount + tiers[1].amount, opts);
    const { hash, receipt } = await this.write("createProgram", [policy, roster, tiers], opts);
    const [ev] = parseEventLogs({ abi: footfallAbi, eventName: "ProgramCreated", logs: receipt.logs });
    return { hash, programId: ev.args.programId, policyHash: ev.args.policyHash };
  }

  async createInvoice(programId: bigint, amount: bigint, refHash: Hex = `0x${"00".repeat(32)}`, opts?: WriteOpts) {
    const { hash, receipt } = await this.write("createInvoice", [programId, amount, refHash], opts);
    const [ev] = parseEventLogs({ abi: footfallAbi, eventName: "InvoiceCreated", logs: receipt.logs });
    return { hash, invoiceId: ev.args.invoiceId };
  }

  /** Approves QUSDC if needed, simulates, then pays. */
  async payInvoice(programId: bigint, invoiceId: bigint, opts?: WriteOpts) {
    const w = this.wallet();
    const inv = await this.getInvoice(programId, invoiceId);
    await this.ensureAllowance(w.account.address, inv.amount, opts);
    return this.write("payInvoice", [programId, invoiceId], opts);
  }

  claim(programId: bigint, tier: 1 | 2, opts?: WriteOpts) { return this.write("claim", [programId, tier], opts); }
  refund(programId: bigint, tier: 1 | 2, opts?: WriteOpts) { return this.write("refund", [programId, tier], opts); }

  // ------------------------------------------------------------------- reads

  private read<T>(functionName: string, args: readonly unknown[] = [], at?: ReadAt): Promise<T> {
    return this.publicClient.readContract({
      address: this.address, abi: footfallAbi, functionName: functionName as never, args: args as never,
      ...(at?.blockNumber !== undefined ? { blockNumber: at.blockNumber } : {}),
    } as never) as Promise<T>;
  }

  // Every read takes an optional `{ blockNumber }`: with it the node answers from the state at that block, so a caller can read
  // several values from one snapshot. Without it the latest state is read, as before.
  getProgram(programId: bigint, at?: ReadAt) { return this.read<ProgramView>("getProgram", [programId], at); }
  getRoster(programId: bigint, at?: ReadAt) { return this.read<readonly Address[]>("getRoster", [programId], at); }
  getInvoice(programId: bigint, invoiceId: bigint, at?: ReadAt) { return this.read<InvoiceView>("getInvoice", [programId, invoiceId], at); }
  getMerchant(programId: bigint, wallet: Address, at?: ReadAt) { return this.read<MerchantView>("getMerchant", [programId, wallet], at); }
  escrow(programId: bigint, at?: ReadAt) { return this.read<readonly [bigint, bigint, bigint, bigint, bigint, bigint]>("escrow", [programId], at); }
  tierState(programId: bigint, tier: 1 | 2, at?: ReadAt) { return this.read<number>("tierState", [programId, tier], at); }
  isEnrolled(programId: bigint, wallet: Address, at?: ReadAt) { return this.read<boolean>("isEnrolled", [programId, wallet], at); }

  /** Invoice status for a checkout page. */
  async getInvoiceStatus(programId: bigint, invoiceId: bigint) {
    const [inv, prog] = await Promise.all([this.getInvoice(programId, invoiceId), this.getProgram(programId)]);
    const block = await this.publicClient.getBlock();
    const now = block.timestamp;
    const exists = inv.merchant !== "0x0000000000000000000000000000000000000000";
    return {
      exists,
      paid: inv.paid,
      merchant: inv.merchant,
      amount: inv.amount,
      payer: inv.payer,
      paidAt: inv.paidAt,
      expiresAt: prog.terms.end, // invoice expiry == programme end
      /** When the programme opens, and the chain's clock when this was read: they say whether an unpayable invoice is early or expired. */
      startsAt: prog.terms.start,
      now,
      payable: exists && !inv.paid && now >= prog.terms.start && now < prog.terms.end,
    };
  }

  /** Merchant activation progress; repeatEligibleAt is when a later payment would count. */
  async getActivationProgress(programId: bigint, merchant: Address) {
    const [m, prog] = await Promise.all([this.getMerchant(programId, merchant), this.getProgram(programId)]);
    return {
      enrolled: m.enrolled,
      firstPaidAt: m.firstPaidAt || undefined,
      repeatEligibleAt: m.firstPaidAt ? BigInt(m.firstPaidAt) + BigInt(prog.terms.minGap) : undefined,
      activated: m.activated,
      firstInvoiceId: m.firstInvoiceId,
      activationInvoiceId: m.activationInvoiceId,
    };
  }

  /** Finds the InvoicePaid log for one invoice (indexed filter), paging through bounded block ranges. */
  async findInvoicePaid(programId: bigint, invoiceId: bigint, fromBlock: bigint, toBlock?: bigint, range: bigint = MAX_LOG_RANGE) {
    const end = toBlock ?? (await this.publicClient.getBlockNumber({ cacheTime: 0 }));
    const event = getAbiItem({ abi: footfallAbi, name: "InvoicePaid" });
    for (let start = fromBlock; start <= end; start += range) {
      const stop = start + range - 1n < end ? start + range - 1n : end;
      const logs = await this.publicClient.getLogs({ address: this.address, event, args: { programId, invoiceId }, fromBlock: start, toBlock: stop });
      if (logs.length) return logs[0];
    }
    return undefined;
  }

  /**
   * Reads all Footfall events for one programme, in windows of at most MAX_LOG_RANGE blocks, from `fromBlock`
   * (store the programme's creation block) to `toBlock`. The programme is selected by its indexed id, so the node
   * returns only that programme's events. The RPC still has to be asked window by window: on a long-running
   * programme prefer an indexed explorer query (see web/lib/history.ts) or start from a recent block.
   */
  async getProgramLogs(programId: bigint, fromBlock: bigint, toBlock?: bigint, range: bigint = MAX_LOG_RANGE) {
    // cacheTime: 0 -- viem caches getBlockNumber for one polling interval; a stale head would miss new events.
    const end = toBlock ?? (await this.publicClient.getBlockNumber({ cacheTime: 0 }));
    const programTopic = pad(toHex(programId), { size: 32 }); // every Footfall event has the programme id as its first indexed argument
    const out = [];
    for (let start = fromBlock; start <= end; start += range) {
      const stop = start + range - 1n < end ? start + range - 1n : end;
      const rows = (await this.publicClient.request({
        method: "eth_getLogs",
        params: [{ address: this.address, fromBlock: toHex(start), toBlock: toHex(stop), topics: [null, programTopic] }],
      } as never)) as unknown as { blockNumber: Hex; logIndex: Hex; transactionIndex: Hex; [k: string]: unknown }[];
      const logs = rows.map((r) => ({ ...r, blockNumber: BigInt(r.blockNumber), logIndex: Number(BigInt(r.logIndex)), transactionIndex: Number(BigInt(r.transactionIndex)) }));
      out.push(...parseEventLogs({ abi: footfallAbi, logs: logs as never }));
    }
    return out;
  }
}
