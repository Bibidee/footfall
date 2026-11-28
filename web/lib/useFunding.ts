"use client";
import { useCallback, useEffect, useState } from "react";
import { gasLimitFor } from "../../helper";
import { useWallet } from "./wallet";

/**
 * The native-token (gas) side of any transaction: what the wallet holds and what a set of transactions could cost at most. The bound is
 * built from the gas limits Footfall sets (a transaction is charged for gas used, not for its limit) at the gas price the RPC reports now.
 */
export function useGasReadiness(gasLimit: bigint) {
  const { publicClient, account } = useWallet();
  const [native, setNative] = useState<bigint>();
  const [gasPrice, setGasPrice] = useState<bigint>();
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    if (!account) { setNative(undefined); setGasPrice(undefined); setFailed(false); return; }
    try {
      const [bal, price] = await Promise.all([
        publicClient.request({ method: "eth_getBalance", params: [account, "latest"] } as never),
        publicClient.request({ method: "eth_gasPrice" } as never),
      ]);
      setNative(BigInt(bal as string));
      setGasPrice(BigInt(price as string));
      setFailed(false);
    } catch {
      setNative(undefined); setGasPrice(undefined); setFailed(true);
    }
  }, [publicClient, account]);
  useEffect(() => { void refresh(); }, [refresh]);
  const gasUpperBound = gasPrice !== undefined ? gasLimit * gasPrice : undefined;
  return { native, gasPrice, gasLimit, gasUpperBound, failed, refresh };
}

/** Funding a programme: the approval plus the creation of a programme with this many wallets. */
export function useFundingReadiness(rosterSize: number) {
  return useGasReadiness(gasLimitFor("approve", 0n) + gasLimitFor("createProgram", 0n, Math.max(rosterSize, 0)));
}
