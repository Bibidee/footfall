import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { display, mono, text } from "@/lib/fonts";
import { EXPLORER_API, RPC_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: { default: "Footfall: pay for activation, not wallet counts", template: "%s · Footfall" },
  description: "Sponsor-funded on-chain activation grants for QIE commerce dApps. The contract records the evidence and releases the money.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#dedfda" };

const originOf = (u?: string) => { try { return u ? new URL(u).origin : undefined; } catch { return undefined; } };
// Both are opened right after first paint (state from the RPC, then event history from the explorer index).
const rpcOrigin = originOf(RPC_URL);
const indexOrigin = originOf(EXPLORER_API);

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mono.variable}`}>
      <head>
        {rpcOrigin && <link rel="preconnect" href={rpcOrigin} />}
        {indexOrigin && indexOrigin !== rpcOrigin && <link rel="preconnect" href={indexOrigin} />}
      </head>
      <body>
        {/* A Suspense boundary above the providers lets React wait for their script files; the one around the page content is in components/shell/Shell.tsx (see docs/KNOWN_LIMITS.md). */}
        <Suspense fallback={null}>
          <Providers>{children}</Providers>
        </Suspense>
      </body>
    </html>
  );
}
