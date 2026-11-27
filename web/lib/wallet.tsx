"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createClient, http, type Address, type PublicClient, type WalletClient } from "viem";
import { getBlock, getBlockNumber, readContract } from "viem/actions";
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
  // Every page reads with three actions (readContract, getBlock, getBlockNumber) plus raw requests. createPublicClient would attach
  // every public action, including signature-recovery code no page runs (about 50 kB of first-load JavaScript), so the read client
  // is built from just these. A full public client (simulate, estimate gas, wait for receipts) is created only when a wallet connects.
  const publicClient = useMemo(() => {
    const base = createClient({ chain, transport: http(undefined, { batch: true }) });
    return Object.assign(base, {
      readContract: (p: never) => readContract(base, p),
      getBlock: (p?: never) => getBlock(base, p),
      getBlockNumber: (p?: never) => getBlockNumber(base, p),
    }) as unknown as PublicClient;
  }, []);
  const [writeReader, setWriteReader] = useState<PublicClient>();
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
    // The wallet half of viem (transaction building and signing helpers) is fetched only when a wallet connects, so pages that
    // only read never download it.
    const { createWalletClient, createPublicClient, custom } = await import("viem");
    setWriteReader(createPublicClient({ chain, transport: http(undefined, { batch: true }) }) as PublicClient);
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
    () => (FOOTFALL_ADDRESS && walletClient && writeReader ? new Footfall(FOOTFALL_ADDRESS, writeReader, walletClient) : undefined),
    [walletClient, writeReader],
  );

  return (
    <WalletCtx.Provider value={{ publicClient, read, account, write, walletKind, wrongChain: !!walletChain && walletChain !== chain.id, connect, switchChain, error }}>
      {children}
    </WalletCtx.Provider>
  );
}
