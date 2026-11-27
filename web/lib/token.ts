"use client";
import { useCallback, useEffect, useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useWallet } from "./wallet";

/** Balance and allowance of the settlement token for the connected wallet (read-only). */
export function useTokenAccount(spender?: Address) {
  const { read, publicClient, account } = useWallet();
  const [data, setData] = useState<{ balance: bigint; allowance: bigint }>();
  const refresh = useCallback(async () => {
    if (!read || !account) return setData(undefined);
    try {
      const token = await read.token();
      const [balance, allowance] = await Promise.all([
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [account, spender ?? read.address] }),
      ]);
      setData({ balance, allowance });
    } catch {
      setData(undefined);
    }
  }, [read, publicClient, account, spender]);
  useEffect(() => { refresh(); }, [refresh]);
  return { ...data, refresh };
}
