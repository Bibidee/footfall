"use client";
import { useCallback, useEffect, useRef } from "react";
import { useWallet } from "./wallet";

/**
 * The contract compares against block.timestamp, so forms should too. This reads the latest block once and
 * keeps the offset to the local clock; `now()` returns chain time in milliseconds (local time until it loads).
 */
export function useChainClock() {
  const { publicClient } = useWallet();
  const offset = useRef(0);
  useEffect(() => {
    let alive = true;
    publicClient.getBlock().then((b) => { if (alive) offset.current = Number(b.timestamp) * 1000 - Date.now(); }).catch(() => undefined);
    return () => { alive = false; };
  }, [publicClient]);
  return useCallback(() => Date.now() + offset.current, []);
}
