import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";
import { TransactionReverted } from "../../helper";

/**
 * Why nothing was sent, for a failure before any hash existed:
 *   rejected    the person declined in the wallet;
 *   simulation  the contract (or token) would have refused it, so it was never sent;
 *   other       no hash came back and the cause is not one of those (a wallet or network fault): whether anything was sent is not known.
 */
export type ErrorKind = "rejected" | "simulation" | "mined-revert" | "other";

export function classifyFailure(e: unknown): ErrorKind {
  if (e instanceof TransactionReverted) return "mined-revert";
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError || (x as { code?: unknown }).code === 4001)) return "rejected";
    if (e.walk((x) => x instanceof ContractFunctionRevertedError)) return "simulation";
  }
  return "other";
}
