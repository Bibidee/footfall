/** @type {import('next').NextConfig} */

// ---------------------------------------------------------------------------------------------------------------
// Security headers. The page talks to at most three network origins besides itself: the chain's JSON-RPC endpoint
// and, on mainnet, the explorer's log index (history) and QIE's read-only name lookup (QIE ID, readability only).
// Everything else is refused, so a compromised dependency or an injected script cannot send data anywhere else.
// See docs/SECURITY.md for the threat model and the trade-offs below.
// ---------------------------------------------------------------------------------------------------------------
const isProd = process.env.NODE_ENV === "production";
const originOf = (u) => { try { return new URL(u).origin; } catch { return undefined; } };
const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 1990);
const rpc = process.env.NEXT_PUBLIC_RPC_URL ?? "https://rpc1mainnet.qie.digital";
const explorer = (process.env.NEXT_PUBLIC_EXPLORER_URL ?? "https://mainnet.qie.digital").replace(/\/$/, "");
const explorerApi = process.env.NEXT_PUBLIC_EXPLORER_API_URL ?? (chainId === 1990 ? `${explorer}/api` : "");
const qieIdUrl = process.env.NEXT_PUBLIC_QIE_ID_URL ?? (chainId === 1990 ? "https://mcp.qie.digital/mcp" : "");
const connectSrc = ["'self'", originOf(rpc), originOf(explorerApi), originOf(qieIdUrl)].filter((v, i, a) => v && a.indexOf(v) === i);

const csp = [
  "default-src 'self'",
  // Next.js writes small inline bootstrap scripts into every page, and a nonce would force every page to be rendered on
  // demand instead of served as a static file. 'unsafe-inline' is the cost; eval is never allowed in production, and
  // scripts can only come from this origin. Connections are limited by connect-src below.
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src ${connectSrc.join(" ")}${isProd ? "" : " ws: wss:"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  isProd && rpc.startsWith("https://") ? "upgrade-insecure-requests" : "",
].filter(Boolean).join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  // The integration helper lives in ../helper and is shared with the scripts.
  // viewTransition: Next 15.5 only bundles React's <ViewTransition> behind this flag (Vercel react-view-transitions skill).
  experimental: { externalDir: true, viewTransition: true },
  typescript: { ignoreBuildErrors: false },
  // ANALYZE=1 emits source maps so bundle contents can be measured; never shipped.
  productionBrowserSourceMaps: process.env.ANALYZE === "1",
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
export default nextConfig;
