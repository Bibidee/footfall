import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { display, mono, text } from "@/lib/fonts";
import { EXPLORER_API, RPC_URL } from "@/lib/config";

// Link previews (Open Graph, X) need absolute URLs. The default is the production address; override it for another deployment.
const siteUrl = (() => { try { return new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://the-footfall.vercel.app"); } catch { return new URL("https://the-footfall.vercel.app"); } })();
const title = "Footfall: pay for activation, not wallet counts";
const description = "Sponsor-funded on-chain activation grants for QIE commerce dApps. The contract records the evidence and releases the money.";
export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: title, template: "%s · Footfall" },
  description,
  openGraph: { type: "website", siteName: "Footfall", title, description },
  twitter: { card: "summary_large_image", title, description },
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
