/** @type {import('next').NextConfig} */

// ---------------------------------------------------------------------------------------------------------------
// Security headers. The page talks to at most three network origins besides itself: the chain's JSON-RPC endpoint
// and, on mainnet, the explorer's log index (history) and QIE's read-only name lookup (QIE ID, readability only).
// Everything else is refused, so a compromised dependency or an injected script cannot send data anywhere else.
// See docs/SECURITY.md for the threat model and the trade-offs below.
// ---------------------------------------------------------------------------------------------------------------
const isProd = process.env.NODE_ENV === "production";
const originOf = (u) => { try { return new URL(u).origin; } catch { return undefined; } };
// A setting that is unset or blank counts as "not given" (the same rule as web/lib/config.ts), so a blank value can never turn
// into chain 0 or an RPC origin missing from the policy below.
const setting = (name) => { const v = process.env[name]; return v && v.trim() !== "" ? v.trim() : undefined; };
const chainId = Number(/^\d+$/.test(setting("NEXT_PUBLIC_CHAIN_ID") ?? "") ? setting("NEXT_PUBLIC_CHAIN_ID") : 1990);
const rpc = setting("NEXT_PUBLIC_RPC_URL") ?? "https://rpc1mainnet.qie.digital";
const explorer = (setting("NEXT_PUBLIC_EXPLORER_URL") ?? "https://mainnet.qie.digital").replace(/\/$/, "");
const explorerApi = process.env.NEXT_PUBLIC_EXPLORER_API_URL ?? (chainId === 1990 ? `${explorer}/api` : ""); // empty switches it off
const qieIdUrl = process.env.NEXT_PUBLIC_QIE_ID_URL ?? (chainId === 1990 ? "https://mcp.qie.digital/mcp" : ""); // empty switches it off

// ---------------------------------------------------------------------------------------------------------------
// Refuse to build with settings that would ship a broken or mis-pointed app. These values are compiled into the browser
// bundle and into the policy below, so a wrong one cannot be fixed by restarting anything: it needs a new build.
// A malformed value fails every build. A missing one fails a Vercel production build, where it would put a site that cannot
// read the contract in front of visitors; local builds and CI may leave the contract unset (the pages then say so).
// ---------------------------------------------------------------------------------------------------------------
const isHttpUrl = (v) => { try { const u = new URL(v); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; } };
const onVercelProduction = process.env.VERCEL_ENV === "production";
const problems = [];
for (const [name, valid, what] of [
  ["NEXT_PUBLIC_CHAIN_ID", (v) => /^\d+$/.test(v), "a whole number, 1990 for QIE mainnet"],
  ["NEXT_PUBLIC_RPC_URL", isHttpUrl, "the chain's JSON-RPC URL"],
  ["NEXT_PUBLIC_EXPLORER_URL", isHttpUrl, "the block explorer's address"],
  ["NEXT_PUBLIC_FOOTFALL_ADDRESS", (v) => /^0x[0-9a-fA-F]{40}$/.test(v), "the deployed Footfall contract address"],
  ["NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK", (v) => /^\d+$/.test(v), "the block the contract was deployed in"],
  ["NEXT_PUBLIC_FEATURED_PROGRAM_ID", (v) => /^[1-9]\d*$/.test(v), "the programme shown on the landing page"],
]) {
  const v = setting(name);
  if (v === undefined) { if (onVercelProduction) problems.push(`${name} is not set (${what})`); }
  else if (!valid(v)) problems.push(`${name} is "${v}", which is not valid (${what})`);
}
for (const name of ["NEXT_PUBLIC_EXPLORER_API_URL", "NEXT_PUBLIC_QIE_ID_URL"]) {
  const v = process.env[name]; // an empty value is allowed: it switches the feature off
  if (v !== undefined && v.trim() !== "" && !isHttpUrl(v.trim())) problems.push(`${name} is "${v}", which is not a URL (leave it empty to switch the feature off)`);
}
if (problems.length) throw new Error(`Invalid public settings for this build:\n  - ${problems.join("\n  - ")}\nSee web/.env.example and docs/DEPLOYMENT.md.`);
// Other QIE nodes the app may read from when the first does not answer (web/lib/config.ts): each one is named here, none by wildcard.
const rpcFallbacks = (process.env.NEXT_PUBLIC_RPC_FALLBACK_URLS ?? (chainId === 1990 ? "https://rpc5mainnet.qie.digital,https://rpc2mainnet.qie.digital" : "")).split(",").map((s) => s.trim()).filter(Boolean);
for (const u of rpcFallbacks) if (!isHttpUrl(u)) problems.push(`NEXT_PUBLIC_RPC_FALLBACK_URLS holds "${u}", which is not a URL (leave the setting empty to switch fallbacks off)`);
if (problems.length) throw new Error(`Invalid public settings for this build:\n  - ${problems.join("\n  - ")}\nSee web/.env.example and docs/DEPLOYMENT.md.`);
const connectSrc = ["'self'", originOf(rpc), ...rpcFallbacks.map(originOf), originOf(explorerApi), originOf(qieIdUrl)].filter((v, i, a) => v && a.indexOf(v) === i);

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
