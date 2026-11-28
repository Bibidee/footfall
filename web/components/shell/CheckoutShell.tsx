"use client";
import Link from "next/link";
import { Suspense, unstable_ViewTransition as ViewTransition, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/Mark";
import { NetworkBanner, SkipLink, WalletErrorBanner } from "@/components/shell/common";
import { WalletPill } from "@/components/shell/WalletStatus";
import { chain } from "@/lib/config";

/** The customer's page: no application navigation, just the brand, the wallet and the invoice. */
export function CheckoutShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[80rem] flex-col px-[max(1rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10">
      <SkipLink />
      <NetworkBanner />
      <header className="border-b border-rule">
        <div className="flex items-center justify-between gap-4 py-3">
          <Link href="/" aria-label="Footfall home" className="-ml-1 p-1"><Wordmark /></Link>
          <WalletPill />
        </div>
      </header>
      <WalletErrorBanner />
      <Suspense fallback={null}>
        <main id="main" className="flex-1 py-8 md:py-12">
          <ViewTransition default="none" update="page-fade"><div>{children}</div></ViewTransition>
        </main>
        <footer className="mx-auto w-full max-w-lg border-t border-rule pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-sm text-mid">
          <p>
            Payments settle in QUSDC on {chain.name} through the Footfall contract. Footfall never holds your keys; your wallet shows exactly what it signs.{" "}
            <Link className="link" href="/security">How this is secured</Link>.
          </p>
        </footer>
      </Suspense>
    </div>
  );
}
