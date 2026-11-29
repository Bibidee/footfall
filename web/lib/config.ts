import { defineChain, type Address } from "viem";
import { qieMainnet } from "../../helper/chain";

/**
 * A public setting that is unset or blank counts as "not given". `??` alone would let an empty value through and turn it into
 * chain 0 or an empty RPC URL; a value of the wrong shape is ignored the same way (next.config.mjs refuses to build with one).
 */
const setting = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : undefined);
const digits = (v: string | undefined) => (v && /^\d+$/.test(v.trim()) ? v.trim() : undefined);

const chainId = Number(digits(process.env.NEXT_PUBLIC_CHAIN_ID) ?? 1990);
const rpc = setting(process.env.NEXT_PUBLIC_RPC_URL) ?? qieMainnet.rpcUrls.default.http[0];
export const RPC_URL = rpc;
/**
 * Other QIE nodes the app may read from when the first one does not answer. Each is checked for the right chain and for keeping up before it
 * is believed (web/lib/rpc.ts). QIE Mainnet defaults to two of QIE's own public nodes, which answered on chain 1990 with the same block hash
 * on 28 Nov 2026. A build may set NEXT_PUBLIC_RPC_FALLBACK_URLS (comma-separated; empty switches this off). Every node is named in the
 * Content-Security-Policy (web/next.config.mjs), so adding one needs a new build.
 */
const fallbackText = process.env.NEXT_PUBLIC_RPC_FALLBACK_URLS ?? (chainId === 1990 ? "https://rpc5mainnet.qie.digital,https://rpc2mainnet.qie.digital" : "");
export const RPC_FALLBACK_URLS: string[] = [...new Set(fallbackText.split(",").map((s) => s.trim().replace(/\/$/, "")).filter((u) => /^https?:\/\/\S+$/.test(u) && u !== rpc.replace(/\/$/, "")))];
/** The configured node first, then the fallbacks. */
export const RPC_URLS: string[] = [rpc, ...RPC_FALLBACK_URLS];
export const EXPLORER = (setting(process.env.NEXT_PUBLIC_EXPLORER_URL) ?? "https://mainnet.qie.digital").replace(/\/$/, "");

export const chain =
  chainId === 1990
    ? defineChain({ ...qieMainnet, rpcUrls: { default: { http: [rpc] } } })
    : defineChain({
        id: chainId,
        name: chainId === 31337 ? "Local test chain" : `Chain ${chainId}`,
        nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [rpc] } },
      });

/**
 * Explorer index used for history only (activity list, transaction links, extra payments). It speaks the Blockscout
 * `?module=logs&action=getLogs` API and answers over any block range, which the RPC does not (10,000 blocks at most).
 * Contract state is never read from it. Unset on local chains; the app then uses bounded RPC log queries.
 */
export const EXPLORER_API = ((process.env.NEXT_PUBLIC_EXPLORER_API_URL ?? (chainId === 1990 ? `${EXPLORER}/api` : "")).replace(/\/$/, "")) || undefined;

const addressSetting = setting(process.env.NEXT_PUBLIC_FOOTFALL_ADDRESS);
/** Undefined (the pages then say no contract is configured) rather than a malformed address that every read would reject. */
export const FOOTFALL_ADDRESS = (addressSetting && /^0x[0-9a-fA-F]{40}$/.test(addressSetting) ? addressSetting : undefined) as Address | undefined;
export const DEPLOY_BLOCK = BigInt(digits(process.env.NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK) ?? "0");
export const TOKEN_SYMBOL = setting(process.env.NEXT_PUBLIC_TOKEN_SYMBOL) ?? "QUSDC";
export const IS_MAINNET = chainId === 1990;
/** The programme shown on the landing page (the mainnet rehearsal). */
export const FEATURED_PROGRAM_ID = (() => { const v = digits(process.env.NEXT_PUBLIC_FEATURED_PROGRAM_ID); return v && /^[1-9]/.test(v) ? v : "1"; })();

export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/address/${a}`;

/** The public source repository (linked from the footer and the security page). */
export const REPO_URL = "https://github.com/Bibidee/footfall";
/** QIE's documentation, for people who need the network details. */
export const QIE_DOCS_URL = "https://docs.qie.digital/";
