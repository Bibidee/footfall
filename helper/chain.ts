import { defineChain } from "viem";

/** QIE mainnet (spec section 5; verified by scripts/check-qie.ts). */
export const qieMainnet = defineChain({
  id: 1990,
  name: "QIE Mainnet",
  nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc1mainnet.qie.digital"] } },
  blockExplorers: { default: { name: "QIE Explorer", url: "https://mainnet.qie.digital" } },
});

/** QUSDC on QIE mainnet: 6 decimals, bridged USDC (spec section 5). */
export const QUSDC_ADDRESS = "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5" as const;
