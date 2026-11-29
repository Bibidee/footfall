"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, unstable_ViewTransition as ViewTransition, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/Mark";
import { NetworkBanner, SkipLink, WalletErrorBanner } from "@/components/shell/common";
import { APP_NAV } from "@/components/shell/nav";
import { WalletCard, WalletPill } from "@/components/shell/WalletStatus";
import { EXPLORER, FOOTFALL_ADDRESS, chain } from "@/lib/config";
import { short } from "@/lib/format";
import { cn } from "@/lib/utils";

function NavLinks({ pathname, orientation }: { pathname: string; orientation: "side" | "strip" }) {
  return (
    <>
      {APP_NAV.map((n) => {
        const current = n.match(pathname);
        const Icon = n.icon;
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              orientation === "side"
                ? "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.9375rem] font-medium transition-colors duration-[var(--dur-fast)]"
                : "inline-flex h-10 shrink-0 items-center gap-2 border-b-[3px] px-3 text-sm font-medium active:bg-sunk",
              orientation === "side"
                ? current ? "bg-white text-ink shadow-plate" : "text-mid hover:bg-white/70 hover:text-ink"
                : current ? "border-led text-ink" : "border-transparent text-mid",
            )}
          >
            {orientation === "side" ? (
              <>
                <span aria-hidden className="led shrink-0" data-kind={current ? undefined : "off"} style={current ? undefined : { opacity: 0.35 }} />
                <Icon aria-hidden className="size-4 shrink-0" />
                {n.label}
              </>
            ) : n.short}
          </Link>
        );
      })}
    </>
  );
}

/**
 * The operational shell: a sidebar on a wide screen, a scrollable strip of the same destinations on a phone, the wallet always in view.
 * The page and the footer sit inside the Suspense boundary that stops React falling back to client rendering (docs/KNOWN_LIMITS.md).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const contract = FOOTFALL_ADDRESS ? `${EXPLORER}/address/${FOOTFALL_ADDRESS}` : undefined;
  return (
    <div className="flex min-h-dvh pt-[env(safe-area-inset-top)]">
      <SkipLink />
      <aside className="hidden w-[17rem] shrink-0 border-r border-rule bg-paper/60 lg:block print:hidden">
        <div className="sticky top-0 flex max-h-dvh flex-col gap-6 overflow-y-auto p-5">
          <Link href="/" aria-label="Footfall home" className="-ml-1 w-fit p-1"><Wordmark /></Link>
          <nav aria-label="Application" className="flex flex-col gap-1"><NavLinks pathname={pathname} orientation="side" /></nav>
          <WalletCard className="mt-auto" />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <NetworkBanner />
        <header className="border-b border-rule px-[max(1rem,env(safe-area-inset-left))] sm:px-6 lg:px-10 print:hidden">
          <div className="flex items-center justify-between gap-4 py-3">
            <Link href="/" aria-label="Footfall home" className="-ml-1 p-1 lg:invisible"><Wordmark /></Link>
            <WalletPill />
          </div>
          <nav aria-label="Application (compact)" className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:hidden"><NavLinks pathname={pathname} orientation="strip" /></nav>
        </header>
        <div className="px-[max(1rem,env(safe-area-inset-left))] sm:px-6 lg:px-10 print:hidden"><WalletErrorBanner /></div>
        <Suspense fallback={null}>
          <main id="main" className="mx-auto w-full max-w-[74rem] flex-1 px-[max(1rem,env(safe-area-inset-left))] py-8 sm:px-6 md:py-10 lg:px-10 print:max-w-none print:p-0">
            <ViewTransition default="none" update="page-fade"><div>{children}</div></ViewTransition>
          </main>
          <footer className="mx-auto grid w-full max-w-[74rem] gap-3 border-t border-rule print:hidden px-[max(1rem,env(safe-area-inset-left))] pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-sm text-mid sm:px-6 md:grid-cols-[1fr_auto] md:gap-12 lg:px-10">
            <p className="max-w-[64ch]">
              Footfall proves that enrolled wallets followed an agreed payment policy. It does not prove a wallet is a unique person or business, that a sale was real,
              or that demand is organic. Not independently audited; keep deposits small.
            </p>
            <p>
              {chain.name}
              {contract && <> · <a translate="no" className="link inline-flex min-h-10 items-center font-mono text-xs" href={contract} target="_blank" rel="noreferrer">{short(FOOTFALL_ADDRESS!)}</a></>}
            </p>
          </footer>
        </Suspense>
      </div>
    </div>
  );
}
