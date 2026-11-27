import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { display, mono, text } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { default: "Footfall: pay for activation, not wallet counts", template: "%s · Footfall" },
  description: "Sponsor-funded on-chain activation grants for QIE commerce dApps. The contract records the evidence and releases the money.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#dedfda" };

const rpcOrigin = (() => { try { return new URL(process.env.NEXT_PUBLIC_RPC_URL ?? "https://rpc1mainnet.qie.digital").origin; } catch { return undefined; } })();

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mono.variable}`}>
      <head>{rpcOrigin && <link rel="preconnect" href={rpcOrigin} />}</head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
