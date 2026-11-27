"use client";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell/Shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WalletProvider } from "@/lib/wallet";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <TooltipProvider>
        <Shell>{children}</Shell>
      </TooltipProvider>
    </WalletProvider>
  );
}
