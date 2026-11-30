"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient, type Address, type PublicClient, type WalletClient } from "viem";
import { getBlock, getBlockNumber, readContract } from "viem/actions";
import { Footfall } from "../../helper";
import { chain, FOOTFALL_ADDRESS, RPC_URLS } from "./config";
import { resilientTransport } from "./rpc";

type Eip1193 = { request: (a: { method: string; params?: unknown[] | object }) => Promise<unknown>; on?: (e: string, f: (...a: any[]) => void) => void };

/** The wallets this page can see, by how they identify themselves. Detection is not proof that a wallet behaves: see docs/archive/HACKATHON_PHASE_05.md. */
export type WalletKind = "qie" | "injected";
export type DetectedWallet = { id: string; name: string; kind: WalletKind; provider: Eip1193 };

/** EIP-6963 (multi-wallet discovery): QIE Wallet announces itself as rdns "me.qiewallet" (QIE's integration guide). */
const QIE_RDNS = "me.qiewallet";
type Announced = { info: { uuid: string; name: string; rdns: string }; provider: Eip1193 };

/**
 * Every provider the page can find, once each: announced ones (EIP-6963), then window.qie (QIE Wallet's own global), then window.ethereum
 * (whichever extension holds it; QIE Wallet claims it only if no other wallet got there first, and reports isMetaMask for compatibility, so
 * that flag is never used to tell wallets apart).
 */
function discover(announced: Announced[]): DetectedWallet[] {
  const w = window as unknown as { qie?: Eip1193; ethereum?: Eip1193 };
  const out: DetectedWallet[] = [];
  const seen = new Set<unknown>();
  const add = (d: DetectedWallet) => { if (typeof d.provider?.request === "function" && !seen.has(d.provider)) { seen.add(d.provider); out.push(d); } };
  for (const a of announced) add({ id: a.info.uuid, name: a.info.rdns === QIE_RDNS ? "QIE Wallet" : a.info.name, kind: a.info.rdns === QIE_RDNS ? "qie" : "injected", provider: a.provider });
  if (w.qie) add({ id: "window.qie", name: "QIE Wallet", kind: "qie", provider: w.qie });
  if (w.ethereum) add({ id: "window.ethereum", name: "Browser wallet", kind: "injected", provider: w.ethereum });
  // QIE Wallet first: it is the wallet this product is built for.
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "qie" ? -1 : 1));
}

/** The wallet's current chain id, or undefined if it cannot say. Wallets answer in hex (lower case from QIE Wallet); a decimal string is read too. Always compared as a number. */
async function chainIdOf(provider: Eip1193): Promise<number | undefined> {
  try { return Number(BigInt((await provider.request({ method: "eth_chainId" })) as string)); } catch { return undefined; }
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

type Ctx = {
  publicClient: PublicClient;
  read: Footfall | undefined;
  account?: Address;
  write?: Footfall;
  /** What the connected wallet calls itself ("QIE Wallet", "Browser wallet"). */
  walletKind?: string;
  /** Wallets detected on this page, QIE Wallet first. Empty if none. */
  wallets: { id: string; name: string; kind: WalletKind }[];
  wrongChain: boolean;
  /** The chain id the wallet reports, once known. */
  walletChainId?: number;
  /** Connect: with no argument, QIE Wallet if present, otherwise the first injected wallet. */
  connect: (kind?: WalletKind) => Promise<void>;
  switchChain: () => Promise<void>;
  /** Asks the wallet to forget this site (wallet_revokePermissions) and drops the account here. Some wallets cannot; the page then forgets it for this visit. */
  disconnect: () => Promise<void>;
  /** Opens the wallet's account chooser (wallet_requestPermissions) where it has one. */
  switchAccount: () => Promise<void>;
  /**
   * Called before every transaction: asks the wallet, right now, which account and network it is on, and throws in words if either is not
   * the one this page is showing. A wallet that changed account or network a moment ago may not have told the page yet.
   */
  assertCurrent: () => Promise<void>;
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
    const base = createClient({ chain, transport: resilientTransport(RPC_URLS, chain) });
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
  const [wallets, setWallets] = useState<DetectedWallet[]>([]);
  // Bumped on every account change, so a slow older attach can never overwrite a newer account.
  const attachSeq = useRef(0);
  const subscribed = useRef(new WeakSet<object>());
  const announced = useRef<Announced[]>([]);
  const active = useRef<{ provider: Eip1193; name: string } | undefined>(undefined);
  // The person pressed Disconnect: do not silently reconnect for the rest of this visit (nothing is stored between visits).
  const manualOff = useRef(false);

  const read = useMemo(() => (FOOTFALL_ADDRESS ? new Footfall(FOOTFALL_ADDRESS, publicClient) : undefined), [publicClient]);

  const attach = useCallback(async (provider: Eip1193, name: string, accounts: Address[]) => {
    const mine = ++attachSeq.current;
    const acct = accounts[0];
    active.current = { provider, name };
    setAccount(acct);
    setWalletKind(name);
    // The wallet half of viem (transaction building and signing helpers) is fetched only when a wallet connects, so pages that
    // only read never download it.
    const { createWalletClient, createPublicClient, custom } = await import("viem");
    const id = await chainIdOf(provider);
    if (mine !== attachSeq.current) return; // the account changed again while this was loading
    setWriteReader(createPublicClient({ chain, transport: resilientTransport(RPC_URLS, chain) }) as PublicClient);
    setWalletClient(createWalletClient({ account: acct, chain, transport: custom(provider as never) }));
    setWalletChain(id);
  }, []);

  /** The wallet no longer shares any account: drop everything that belonged to it, so nothing can be sent from a stale one. */
  const forget = useCallback(() => {
    attachSeq.current++;
    active.current = undefined;
    setAccount(undefined);
    setWalletClient(undefined);
    setWalletKind(undefined);
    setWalletChain(undefined);
  }, []);

  /**
   * Listen to the wallet once per provider for as long as the page is open. This must not depend on how the account was
   * attached: a wallet that was already authorised reconnects silently, and a later switch of account or network in the
   * wallet still has to be seen (otherwise the page would keep offering the old account on the wrong network).
   * QIE Wallet reports a site being disconnected as accountsChanged with an empty list, never as a "disconnect" event.
   */
  const subscribe = useCallback((provider: Eip1193, name: string) => {
    if (!provider.on || subscribed.current.has(provider)) return;
    subscribed.current.add(provider);
    provider.on("accountsChanged", (a: Address[]) => {
      // Only the wallet this page is using may change what it shows; another installed wallet's events are not ours.
      if (active.current && active.current.provider !== provider) return;
      if (a?.[0]) attach(provider, name, a).catch(() => undefined);
      else forget();
    });
    provider.on("chainChanged", (id: string) => {
      if (active.current && active.current.provider !== provider) return;
      try { setWalletChain(Number(BigInt(id))); } catch { setWalletChain(undefined); }
    });
  }, [attach, forget]);

  const pick = useCallback((kind?: WalletKind): DetectedWallet | undefined => {
    const list = discover(announced.current);
    return kind ? list.find((d) => d.kind === kind) : list[0];
  }, []);

  const connect = useCallback(async (which?: WalletKind) => {
    setError(undefined);
    manualOff.current = false;
    // Callers pass this straight to onClick, which hands it an event: only the two real kinds mean anything.
    const kind = which === "qie" || which === "injected" ? which : undefined;
    const d = pick(kind);
    if (!d) return setError(kind === "qie"
      ? "QIE Wallet was not found on this page. Install the QIE Wallet extension and reload, or connect another wallet. Every programme can still be read without one."
      : "No wallet found. Open this page in QIE Wallet or install a browser wallet to fund, invoice, pay or claim. Every programme can still be read without one.");
    try {
      subscribe(d.provider, d.name);
      const accounts = (await d.provider.request({ method: "eth_requestAccounts" })) as Address[];
      if (!accounts?.[0]) throw new Error("The wallet did not share an account.");
      await attach(d.provider, d.name, accounts);
    } catch (e) {
      const code = (e as { code?: number }).code;
      setError(code === 4001 ? `You declined the connection in ${d.name}, so nothing was shared. Press Connect to try again.`
        : code === -32002 ? `${d.name} already has a connection request open. Open it, answer it, then try again.`
        : (e as Error).message ?? "Wallet connection rejected");
    }
  }, [attach, subscribe, pick]);

  const switchChain = useCallback(async () => {
    const p = active.current?.provider ?? pick()?.provider;
    if (!p) return;
    setError(undefined);
    const hex = `0x${chain.id.toString(16)}`;
    try {
      await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      // The person said no: do not open a second prompt. Anything else (typically "this network is not added yet") falls through to adding it.
      if ((e as { code?: number }).code === 4001) return;
      try {
        await p.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: hex, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: chain.rpcUrls.default.http, blockExplorerUrls: chain.blockExplorers?.default ? [chain.blockExplorers.default.url] : [] }],
        });
      } catch (e2) {
        setError((e2 as Error).message);
        return;
      }
    }
    // Not every wallet emits chainChanged for a switch the page asked for, so read it back.
    setWalletChain(await chainIdOf(p));
  }, [pick]);

  const disconnect = useCallback(async () => {
    const p = active.current?.provider;
    manualOff.current = true;
    if (p) { try { await p.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }); } catch { /* not every wallet can: the page still forgets the account */ } }
    forget();
  }, [forget]);

  const switchAccount = useCallback(async () => {
    const a = active.current;
    if (!a) return;
    setError(undefined);
    try {
      await a.provider.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
      const accounts = (await a.provider.request({ method: "eth_accounts" })) as Address[];
      if (accounts?.[0]) await attach(a.provider, a.name, accounts); else forget();
    } catch (e) {
      if ((e as { code?: number }).code === 4001) return;
      setError(`${a.name} could not open its account chooser from here. Switch account inside the wallet; this page follows.`);
    }
  }, [attach, forget]);

  const assertCurrent = useCallback(async () => {
    const a = active.current;
    if (!a || !account) throw new Error("No wallet is connected. Connect a wallet to continue.");
    const [accts, id] = await Promise.all([
      a.provider.request({ method: "eth_accounts" }).catch(() => undefined) as Promise<Address[] | undefined>,
      chainIdOf(a.provider),
    ]);
    const now = accts?.[0];
    if (accts && !now) { forget(); throw new Error(`${a.name} is no longer connected to this site. Connect again to continue.`); }
    if (now && now.toLowerCase() !== account.toLowerCase()) {
      void attach(a.provider, a.name, accts!);
      throw new Error(`${a.name} is now on ${short(now)}, not ${short(account)}, which this page was using. The page has followed it. Check the details and press the button again.`);
    }
    if (id !== undefined && id !== chain.id) {
      setWalletChain(id);
      throw new Error(`${a.name} is on chain ${id}, not ${chain.name} (chain ${chain.id}). Switch network, then press the button again.`);
    }
  }, [account, attach, forget]);

  useEffect(() => {
    // EIP-6963: wallets announce themselves when asked, and again if they load late.
    const onAnnounce = (e: Event) => {
      const d = (e as CustomEvent<Announced>).detail;
      if (typeof d?.provider?.request === "function" && !announced.current.some((x) => x.provider === d.provider)) announced.current = [...announced.current, d];
      setWallets(discover(announced.current));
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const found = discover(announced.current);
    setWallets(found);
    for (const d of found) subscribe(d.provider, d.name); // also notices a connection made from a wallet's own menu
    // Silent reconnect if a wallet is already authorised for this site (never a popup), unless the person just disconnected.
    (async () => {
      for (const d of found) {
        if (manualOff.current) return;
        try {
          const list = (await d.provider.request({ method: "eth_accounts" })) as Address[];
          if (list?.[0] && !manualOff.current) { await attach(d.provider, d.name, list); return; }
        } catch { /* try the next one */ }
      }
    })();
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, [attach, subscribe]);

  const dismissError = useCallback(() => setError(undefined), []);

  const write = useMemo(
    () => (FOOTFALL_ADDRESS && walletClient && writeReader ? new Footfall(FOOTFALL_ADDRESS, writeReader, walletClient) : undefined),
    [walletClient, writeReader],
  );

  return (
    <WalletCtx.Provider value={{
      publicClient, read, account, write, walletKind, wallets: wallets.map(({ id, name, kind }) => ({ id, name, kind })),
      walletChainId: walletChain, wrongChain: !!walletChain && walletChain !== chain.id,
      connect, switchChain, disconnect, switchAccount, assertCurrent, error, dismissError,
    }}>
      {children}
    </WalletCtx.Provider>
  );
}
