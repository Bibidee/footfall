"use client";
import type { ReactNode } from "react";
import { Shell } from "../components/ui";
import { WalletProvider } from "../lib/wallet";

export function Providers({ children }: { children: ReactNode }) {
  return <WalletProvider><Shell>{children}</Shell></WalletProvider>;
}
