import { defineChain, type Address } from "viem";
import { qieMainnet } from "../../helper/chain";

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 1990);
const rpc = process.env.NEXT_PUBLIC_RPC_URL ?? qieMainnet.rpcUrls.default.http[0];
export const EXPLORER = (process.env.NEXT_PUBLIC_EXPLORER_URL ?? "https://mainnet.qie.digital").replace(/\/$/, "");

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

export const FOOTFALL_ADDRESS = (process.env.NEXT_PUBLIC_FOOTFALL_ADDRESS || undefined) as Address | undefined;
export const DEPLOY_BLOCK = BigInt(process.env.NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK || "0");
export const TOKEN_SYMBOL = process.env.NEXT_PUBLIC_TOKEN_SYMBOL ?? "QUSDC";
export const IS_MAINNET = chainId === 1990;
/** The programme shown on the landing page (the mainnet rehearsal). */
export const FEATURED_PROGRAM_ID = process.env.NEXT_PUBLIC_FEATURED_PROGRAM_ID || "1";

export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/address/${a}`;
