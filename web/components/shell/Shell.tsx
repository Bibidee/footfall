"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, unstable_ViewTransition as ViewTransition, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/Mark";
import { Button } from "@/components/ui/button";
import { FOOTFALL_ADDRESS, EXPLORER, chain } from "@/lib/config";
import { short } from "@/lib/format";
import { useQieId } from "@/lib/qieid";
import { useWallet } from "@/lib/wallet";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Overview", match: (p: string) => p === "/" || p.startsWith("/program") },
  { href: "/create", label: "Create programme", match: (p: string) => p.startsWith("/create") },
  { href: "/integrate", label: "Integrate", match: (p: string) => p.startsWith("/integrate") },
];

function WalletControl() {
  const w = useWallet();
  const qieId = useQieId(w.account);
  if (!w.account) {
    return (
      <Button variant="quiet" size="sm" onClick={w.connect}>
        Connect wallet
      </Button>
    );
  }
  if (w.wrongChain) {
    return (
      <Button variant="alarm" size="sm" onClick={w.switchChain}>
        Switch to {chain.name}
      </Button>
    );
  }
  return (
    <span className="inline-flex h-10 items-center gap-2.5 rounded-full border-2 border-edge px-3.5 md:h-9" title={qieId ? `${qieId} · ${w.account}` : w.account}>
      <span aria-hidden className="led" data-kind="go" />
      <span translate="no" className="font-mono text-xs">{qieId ?? short(w.account)}</span>
      <span className="sr-only">Connected with {w.walletKind}</span>
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const w = useWallet();
  return (
    <div className="mx-auto flex min-h-dvh max-w-[80rem] flex-col px-[max(1rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:border-2 focus:border-ink focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold"
      >
        Skip to content
      </a>
      <header className="border-b border-rule">
        <div className="flex items-center justify-between gap-4 py-3">
          <Link href="/" aria-label="Footfall home" className="-ml-1 p-1">
            <Wordmark />
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.match(pathname) ? "page" : undefined}
                className={cn(
                  "border-b-[3px] border-transparent py-1 text-sm font-medium text-mid transition-colors duration-[var(--dur-fast)] hover:text-ink active:text-ink",
                  n.match(pathname) && "border-led text-ink",
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <WalletControl />
        </div>
        <nav aria-label="Primary (compact)" className="-mx-1 flex gap-1 overflow-x-auto pb-2 md:hidden">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={n.match(pathname) ? "page" : undefined}
              className={cn(
                "inline-flex h-10 shrink-0 items-center border-b-[3px] border-transparent px-3 text-sm font-medium text-mid active:bg-sunk",
                n.match(pathname) && "border-led text-ink",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      {/* Every connect or network control reports here, so a press never ends in silence (for example when no wallet is installed). */}
      {w.error && (
        <div role="alert" className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-1 rounded-lg border-2 border-alarm bg-paper px-4 py-3 text-sm">
          <p className="min-w-0 max-w-[70ch]">{w.error}</p>
          <button type="button" className="link inline-flex min-h-10 shrink-0 items-center" onClick={w.dismissError}>Dismiss</button>
        </div>
      )}
      {/*
        React needs somewhere to wait while the page's script files arrive. Without a Suspense boundary around the page, a late file
        could make hydration fail on about 1 load in 100: React's hydration cursor ended up inside the page's root element when it
        retried, it reported error #418, threw the server's HTML away and rendered the page again in the browser. With this boundary (and
        the one around the providers in the root layout) none failed in 1,650 test loads, in which every script file is delayed by up
        to 1.2 s. React sends the page content in a hidden block and reveals it with a small inline script, so there is no page content
        without JavaScript (only the header stays in the HTML), which this app needs anyway. The footer is inside the boundary on purpose:
        outside it, the footer is painted first and then pushed down when the content appears (layout shift). Measure with
        scripts/hydration-stress.js; background in docs/KNOWN_LIMITS.md.
      */}
      <Suspense fallback={null}>
        <main id="main" className="flex-1 py-8 md:py-12">
          {/* Route changes cross-fade quickly: lateral navigation, so no directional slide (react-view-transitions skill). */}
          <ViewTransition default="none" update="page-fade">
            <div>{children}</div>
          </ViewTransition>
        </main>
        <footer className="grid gap-6 border-t border-rule pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-sm text-mid md:grid-cols-[1fr_auto] md:gap-16">
          <p className="max-w-[60ch]">
            Footfall proves that enrolled wallets followed an agreed payment policy. It does not prove a wallet is a unique person or business,
            that a sale was real, or that demand is organic. Not audited.
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt>Network</dt>
            <dd className="text-ink">{chain.name}</dd>
            {FOOTFALL_ADDRESS && (
              <>
                <dt>Contract</dt>
                <dd>
                  <a className="link font-mono text-xs break-all" href={`${EXPLORER}/address/${FOOTFALL_ADDRESS}?tab=contract`} target="_blank" rel="noreferrer">
                    {short(FOOTFALL_ADDRESS)} (verified source)
                  </a>
                </dd>
              </>
            )}
          </dl>
        </footer>
      </Suspense>
    </div>
  );
}
