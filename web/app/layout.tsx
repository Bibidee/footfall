import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { display, mono, text } from "@/lib/fonts";
import { EXPLORER_API } from "@/lib/config";

export const metadata: Metadata = {
  title: { default: "Footfall: pay for activation, not wallet counts", template: "%s · Footfall" },
  description: "Sponsor-funded on-chain activation grants for QIE commerce dApps. The contract records the evidence and releases the money.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#dedfda" };

const originOf = (u?: string) => { try { return u ? new URL(u).origin : undefined; } catch { return undefined; } };
// Both are opened right after first paint (state from the RPC, then event history from the explorer index).
const rpcOrigin = originOf(process.env.NEXT_PUBLIC_RPC_URL ?? "https://rpc1mainnet.qie.digital");
const indexOrigin = originOf(EXPLORER_API);

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mono.variable}`}>
      <head>
        {rpcOrigin && <link rel="preconnect" href={rpcOrigin} />}
        {indexOrigin && indexOrigin !== rpcOrigin && <link rel="preconnect" href={indexOrigin} />}
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
