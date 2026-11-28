"use client";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WalletProvider } from "@/lib/wallet";

/** Wallet and tooltips for every route; each route group supplies its own shell (marketing, application, checkout). */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <TooltipProvider>{children}</TooltipProvider>
    </WalletProvider>
  );
}
