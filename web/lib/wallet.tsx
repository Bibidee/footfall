"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPublicClient, createWalletClient, custom, http, type Address, type PublicClient, type WalletClient } from "viem";
import { Footfall } from "../../helper";
import { chain, FOOTFALL_ADDRESS } from "./config";

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown>; on?: (e: string, f: (...a: any[]) => void) => void };

/** QIE Wallet exposes window.qie (spec section 5); a standard EIP-1193 provider is the fallback. */
function detect(): { provider: Eip1193; kind: "QIE Wallet" | "Injected wallet" } | undefined {
  const w = window as unknown as { qie?: Eip1193; ethereum?: Eip1193 };
  if (w.qie?.request) return { provider: w.qie, kind: "QIE Wallet" };
  if (w.ethereum?.request) return { provider: w.ethereum, kind: "Injected wallet" };
  return undefined;
}

type Ctx = {
  publicClient: PublicClient;
  read: Footfall | undefined;
  account?: Address;
  write?: Footfall;
  walletKind?: string;
  wrongChain: boolean;
  connect: () => Promise<void>;
  switchChain: () => Promise<void>;
  error?: string;
};
const WalletCtx = createContext<Ctx | null>(null);
export const useWallet = () => {
  const c = useContext(WalletCtx);
  if (!c) throw new Error("WalletProvider missing");
  return c;
};

export function WalletProvider({ children }: { children: ReactNode }) {
  const publicClient = useMemo(() => createPublicClient({ chain, transport: http(undefined, { batch: true }) }) as PublicClient, []);
  const [account, setAccount] = useState<Address>();
  const [walletClient, setWalletClient] = useState<WalletClient>();
  const [walletKind, setWalletKind] = useState<string>();
  const [walletChain, setWalletChain] = useState<number>();
  const [error, setError] = useState<string>();

  const read = useMemo(() => (FOOTFALL_ADDRESS ? new Footfall(FOOTFALL_ADDRESS, publicClient) : undefined), [publicClient]);

  const attach = useCallback(async (provider: Eip1193, kind: string, accounts: Address[]) => {
    const acct = accounts[0];
    setAccount(acct);
    setWalletKind(kind);
    setWalletClient(createWalletClient({ account: acct, chain, transport: custom(provider as never) }));
    setWalletChain(Number(BigInt((await provider.request({ method: "eth_chainId" })) as string)));
  }, []);

  const connect = useCallback(async () => {
    setError(undefined);
    const d = detect();
    if (!d) return setError("No wallet found. Open this page in QIE Wallet or install a browser wallet.");
    try {
      const accounts = (await d.provider.request({ method: "eth_requestAccounts" })) as Address[];
      await attach(d.provider, d.kind, accounts);
      d.provider.on?.("accountsChanged", (a: Address[]) => (a[0] ? attach(d.provider, d.kind, a) : setAccount(undefined)));
      d.provider.on?.("chainChanged", (id: string) => setWalletChain(Number(BigInt(id))));
    } catch (e) {
      setError((e as Error).message ?? "Wallet connection rejected");
    }
  }, [attach]);

  const switchChain = useCallback(async () => {
    const d = detect();
    if (!d) return;
    const hex = `0x${chain.id.toString(16)}`;
    try {
      await d.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch {
      try {
        await d.provider.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: hex, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: chain.rpcUrls.default.http, blockExplorerUrls: chain.blockExplorers?.default ? [chain.blockExplorers.default.url] : [] }],
        });
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }, []);

  useEffect(() => {
    // Silent reconnect if the site is already authorised.
    const d = detect();
    d?.provider.request({ method: "eth_accounts" }).then((a) => {
      const list = a as Address[];
      if (list[0]) attach(d.provider, d.kind, list);
    }).catch(() => undefined);
  }, [attach]);

  const write = useMemo(
    () => (FOOTFALL_ADDRESS && walletClient ? new Footfall(FOOTFALL_ADDRESS, publicClient, walletClient) : undefined),
    [walletClient, publicClient],
  );

  return (
    <WalletCtx.Provider value={{ publicClient, read, account, write, walletKind, wrongChain: !!walletChain && walletChain !== chain.id, connect, switchChain, error }}>
      {children}
    </WalletCtx.Provider>
  );
}
