"use client";
import Link from "next/link";
import { Suspense, unstable_ViewTransition as ViewTransition, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/Mark";
import { NetworkBanner, SkipLink, WalletErrorBanner } from "@/components/shell/common";
import { MARKETING_NAV } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { EXPLORER, FOOTFALL_ADDRESS, QIE_DOCS_URL, REPO_URL, chain } from "@/lib/config";
import { short } from "@/lib/format";

function Footer() {
  const contract = FOOTFALL_ADDRESS ? `${EXPLORER}/address/${FOOTFALL_ADDRESS}` : undefined;
  const group = "flex flex-col gap-2";
  return (
    <footer className="mt-20 grid gap-10 border-t border-rule pt-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-sm md:grid-cols-[1.3fr_repeat(3,1fr)]">
      <div className="flex max-w-[34ch] flex-col gap-3">
        <Wordmark />
        <p className="text-mid">Outcome-based funding for merchant activation on {chain.name}. Not independently audited.</p>
      </div>
      <nav aria-label="Product" className={group}>
        <p className="silk">Product</p>
        <Link className="link inline-flex min-h-10 w-fit items-center" href="/programmes">Explore programmes</Link>
        <Link className="link inline-flex min-h-10 w-fit items-center" href="/create">Create a programme</Link>
        <Link className="link inline-flex min-h-10 w-fit items-center" href="/app/reports">Evidence and reports</Link>
      </nav>
      <nav aria-label="Developers" className={group}>
        <p className="silk">Developers</p>
        <Link className="link inline-flex min-h-10 w-fit items-center" href="/integrate">Integration guide</Link>
        <a className="link inline-flex min-h-10 w-fit items-center" href={REPO_URL} target="_blank" rel="noreferrer">Source code</a>
        {contract && <a className="link inline-flex min-h-10 w-fit items-center" href={`${contract}?tab=contract`} target="_blank" rel="noreferrer">Verified contract source</a>}
      </nav>
      <div className={group}>
        <p className="silk">Trust and network</p>
        <Link className="link inline-flex min-h-10 w-fit items-center" href="/security">Security and trust assumptions</Link>
        <a className="link inline-flex min-h-10 w-fit items-center" href={QIE_DOCS_URL} target="_blank" rel="noreferrer">QIE network documentation</a>
        <p className="text-mid">{chain.name}, chain {chain.id}</p>
        {contract && <a translate="no" className="link inline-flex min-h-10 w-fit items-center font-mono text-xs" href={contract} target="_blank" rel="noreferrer">{short(FOOTFALL_ADDRESS!)}</a>}
      </div>
    </footer>
  );
}

/** The public face: a header with the five destinations and a launch button, the page, and a footer with the links a reviewer or developer looks for. */
export function MarketingShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[80rem] flex-col px-[max(1rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10">
      <SkipLink />
      <NetworkBanner />
      <header className="border-b border-rule">
        <div className="flex items-center justify-between gap-4 py-3">
          <Link href="/" aria-label="Footfall home" className="-ml-1 p-1"><Wordmark /></Link>
          <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
            {MARKETING_NAV.map((n) => (
              <Link key={n.href} href={n.href} className="border-b-[3px] border-transparent py-1 text-sm font-medium text-mid transition-colors duration-[var(--dur-fast)] hover:text-ink">
                {n.label}
              </Link>
            ))}
          </nav>
          <Button asChild size="sm"><Link href="/app">Launch app</Link></Button>
        </div>
        <nav aria-label="Primary (compact)" className="-mx-1 flex gap-1 overflow-x-auto pb-2 md:hidden">
          {MARKETING_NAV.map((n) => (
            <Link key={n.href} href={n.href} className="inline-flex h-10 shrink-0 items-center border-b-[3px] border-transparent px-3 text-sm font-medium text-mid active:bg-sunk">
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <WalletErrorBanner />
      {/*
        React needs somewhere to wait while the page's script files arrive: without a Suspense boundary around the page, a late file
        could make hydration fail on about 1 load in 100 (error #418; docs/KNOWN_LIMITS.md). The boundary sits right after the header and
        holds the page and the footer (outside it the footer would be painted first and then pushed down). Every shell keeps this shape.
      */}
      <Suspense fallback={null}>
        <main id="main" className="flex-1 py-8 md:py-12">
          <ViewTransition default="none" update="page-fade"><div>{children}</div></ViewTransition>
        </main>
        <Footer />
      </Suspense>
    </div>
  );
}
