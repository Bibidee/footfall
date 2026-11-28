"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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

/** The wallet's current chain id, or undefined if it cannot say. Wallets answer in hex; a decimal string is read too. */
async function chainIdOf(provider: Eip1193): Promise<number | undefined> {
  try { return Number(BigInt((await provider.request({ method: "eth_chainId" })) as string)); } catch { return undefined; }
}

type Ctx = {
  publicClient: PublicClient;
  read: Footfall | undefined;
  account?: Address;
  write?: Footfall;
  walletKind?: string;
  wrongChain: boolean;
  /** The chain id the wallet reports, once known. */
  walletChainId?: number;
  connect: () => Promise<void>;
  switchChain: () => Promise<void>;
  /** The last wallet problem in plain words (no wallet, refused connection, network could not be added). Shown once, in the shell. */
  error?: string;
  dismissError: () => void;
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
  // Bumped on every account change, so a slow older attach can never overwrite a newer account.
  const attachSeq = useRef(0);
  const subscribed = useRef(new WeakSet<object>());

  const read = useMemo(() => (FOOTFALL_ADDRESS ? new Footfall(FOOTFALL_ADDRESS, publicClient) : undefined), [publicClient]);

  const attach = useCallback(async (provider: Eip1193, kind: string, accounts: Address[]) => {
    const mine = ++attachSeq.current;
    const acct = accounts[0];
    setAccount(acct);
    setWalletKind(kind);
    // The wallet half of viem (transaction building and signing helpers) is fetched only when a wallet connects, so pages that
    // only read never download it.
    const { createWalletClient, createPublicClient, custom } = await import("viem");
    const id = await chainIdOf(provider);
    if (mine !== attachSeq.current) return; // the account changed again while this was loading
    setWriteReader(createPublicClient({ chain, transport: http(undefined, { batch: true }) }) as PublicClient);
    setWalletClient(createWalletClient({ account: acct, chain, transport: custom(provider as never) }));
    setWalletChain(id);
  }, []);

  /** The wallet no longer shares any account: drop everything that belonged to it, so nothing can be sent from a stale one. */
  const forget = useCallback(() => {
    attachSeq.current++;
    setAccount(undefined);
    setWalletClient(undefined);
    setWalletKind(undefined);
    setWalletChain(undefined);
  }, []);

  /**
   * Listen to the wallet once per provider for as long as the page is open. This must not depend on how the account was
   * attached: a wallet that was already authorised reconnects silently, and a later switch of account or network in the
   * wallet still has to be seen (otherwise the page would keep offering the old account on the wrong network).
   */
  const subscribe = useCallback((provider: Eip1193, kind: string) => {
    if (!provider.on || subscribed.current.has(provider)) return;
    subscribed.current.add(provider);
    provider.on("accountsChanged", (a: Address[]) => {
      if (a?.[0]) attach(provider, kind, a).catch(() => undefined);
      else forget();
    });
    provider.on("chainChanged", (id: string) => {
      try { setWalletChain(Number(BigInt(id))); } catch { setWalletChain(undefined); }
    });
  }, [attach, forget]);

  const connect = useCallback(async () => {
    setError(undefined);
    const d = detect();
    if (!d) return setError("No wallet found. Open this page in QIE Wallet or install a browser wallet to fund, invoice, pay or claim. Every programme can still be read without one.");
    try {
      subscribe(d.provider, d.kind);
      const accounts = (await d.provider.request({ method: "eth_requestAccounts" })) as Address[];
      if (!accounts?.[0]) throw new Error("The wallet did not share an account.");
      await attach(d.provider, d.kind, accounts);
    } catch (e) {
      setError((e as Error).message ?? "Wallet connection rejected");
    }
  }, [attach, subscribe]);

  const switchChain = useCallback(async () => {
    const d = detect();
    if (!d) return;
    setError(undefined);
    const hex = `0x${chain.id.toString(16)}`;
    try {
      await d.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      // The person said no: do not open a second prompt. Anything else (typically "this network is not added yet") falls through to adding it.
      if ((e as { code?: number }).code === 4001) return;
      try {
        await d.provider.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: hex, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: chain.rpcUrls.default.http, blockExplorerUrls: chain.blockExplorers?.default ? [chain.blockExplorers.default.url] : [] }],
        });
      } catch (e2) {
        setError((e2 as Error).message);
        return;
      }
    }
    // Not every wallet emits chainChanged for a switch the page asked for, so read it back.
    setWalletChain(await chainIdOf(d.provider));
  }, []);

  useEffect(() => {
    const d = detect();
    if (!d) return;
    subscribe(d.provider, d.kind); // also notices a connection made from the wallet's own menu
    // Silent reconnect if the site is already authorised.
    d.provider.request({ method: "eth_accounts" }).then((a) => {
      const list = a as Address[];
      if (list?.[0]) return attach(d.provider, d.kind, list);
    }).catch(() => undefined);
  }, [attach, subscribe]);

  const dismissError = useCallback(() => setError(undefined), []);

  const write = useMemo(
    () => (FOOTFALL_ADDRESS && walletClient && writeReader ? new Footfall(FOOTFALL_ADDRESS, writeReader, walletClient) : undefined),
    [walletClient, writeReader],
  );

  return (
    <WalletCtx.Provider value={{ publicClient, read, account, write, walletKind, walletChainId: walletChain, wrongChain: !!walletChain && walletChain !== chain.id, connect, switchChain, error, dismissError }}>
      {children}
    </WalletCtx.Provider>
  );
}
