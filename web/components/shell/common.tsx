"use client";
import { useWallet } from "@/lib/wallet";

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
