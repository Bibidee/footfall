"use client";
import { useEffect, useState } from "react";
import { IS_MAINNET, chain } from "@/lib/config";
import { QIE_MAINNET_ID, verifyDeployment, type NetCheck } from "@/lib/netcheck";
import { useWallet } from "@/lib/wallet";
import { QUSDC_ADDRESS } from "../../../helper";

/** First tab stop on every page. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:border-2 focus:border-ink focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold"
    >
      Skip to content
    </a>
  );
}

/** Every connect or network control reports here, so a press never ends in silence (for example when no wallet is installed). */
export function WalletErrorBanner() {
  const w = useWallet();
  if (!w.error) return null;
  return (
    <div role="alert" className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-1 rounded-lg border-2 border-alarm bg-paper px-4 py-3 text-sm">
      <p className="min-w-0 max-w-[70ch]">{w.error}</p>
      <button type="button" className="link inline-flex min-h-10 shrink-0 items-center" onClick={w.dismissError}>Dismiss</button>
    </div>
  );
}

let netCheckOnce: Promise<NetCheck> | undefined;

/** The live check of RPC, contract and token against the build's configuration, run once per visit and shared by every caller. */
export function useNetCheck(): { result?: NetCheck; run: () => void } {
  const { read } = useWallet();
  const [result, setResult] = useState<NetCheck>();
  const run = () => {
    if (!read) return;
    netCheckOnce = verifyDeployment({ read, chainId: chain.id, chainName: chain.name, expectedToken: QUSDC_ADDRESS, decimals: 6 });
    void netCheckOnce.then(setResult);
  };
  useEffect(() => {
    if (!read) return;
    if (!netCheckOnce) netCheckOnce = verifyDeployment({ read, chainId: chain.id, chainName: chain.name, expectedToken: QUSDC_ADDRESS, decimals: 6 });
    let live = true;
    void netCheckOnce.then((r) => { if (live) setResult(r); });
    return () => { live = false; };
  }, [read]);
  return { result, run };
}

/**
 * Two jobs. On any build that is not QIE Mainnet it says so, on every page, so a test chain can never be taken for the real one. On a
 * mainnet build it is silent unless the live check finds the RPC, the contract or the token is not what this build says it is.
 */
export function NetworkBanner() {
  if (!IS_MAINNET) {
    return (
      <section aria-label="Network status" data-network-banner className="border-b-2 border-ink bg-hivis px-4 py-2 text-center text-sm font-semibold text-ink">
        Test network: {chain.name} (chain {chain.id}). This is not QIE Mainnet, and nothing on this site is QIE Mainnet activity.
      </section>
    );
  }
  return <MainnetGuard />;
}

function MainnetGuard() {
  const { result } = useNetCheck();
  if (!result || !result.failed) return null;
  const bad = result.checks.filter((c) => c.ok === false);
  return (
    <section aria-label="Network status" data-network-banner="failed" className="border-b-2 border-alarm bg-white px-4 py-3 text-sm text-alarm">
      <div role="alert">
        <p className="font-semibold">This page&apos;s configuration does not match QIE Mainnet (chain {QIE_MAINNET_ID}). Do not send anything from it.</p>
        <ul className="mt-1 list-disc pl-5">{bad.map((b) => <li key={b.id}>{b.detail}</li>)}</ul>
      </div>
    </section>
  );
}
