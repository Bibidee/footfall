import { ArrowUpRight } from "lucide-react";
import { IS_MAINNET, TOKEN_SYMBOL } from "@/lib/config";
import { QUSDC_ADDRESS } from "../../../helper";

/**
 * How to get QUSDC when you hold QIE or USDC: two official QIE sites, opened in a new tab. These are EXTERNAL links, not an integrated
 * swap. Footfall does not quote a price, check liquidity, or move anything for you there. QIE's own documentation lists no public router
 * or swap interface for an app to call, so a native swap would have to guess; this does not. Shown only on a mainnet build (a test chain
 * has no real QUSDC to get).
 */
export function GetQusdc({ className }: { className?: string }) {
  if (!IS_MAINNET) return null;
  const link = "link inline-flex min-h-10 items-center gap-1";
  return (
    <div data-get-qusdc className={className}>
      <p className="font-semibold">Need {TOKEN_SYMBOL}?</p>
      <p className="mt-1 text-sm text-mid">
        QIE&apos;s own sites can get it for you. They are external: Footfall does not integrate a swap, quote a price or check liquidity there. Check the quote and that the token address is <span className="break-all font-mono text-xs text-ink">{QUSDC_ADDRESS}</span> before you confirm anything in your wallet.
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <li><a className={link} href="https://stable.qie.digital" target="_blank" rel="noreferrer">Mint {TOKEN_SYMBOL} (QIE&apos;s QUSDC app) <ArrowUpRight className="size-3.5" aria-hidden /></a></li>
        <li><a className={link} href="https://dex.qie.digital" target="_blank" rel="noreferrer">Trade on QIEDEX <ArrowUpRight className="size-3.5" aria-hidden /></a></li>
        <li><a className={link} href="https://docs.stable.qie.digital/how-qusdc-works" target="_blank" rel="noreferrer">How {TOKEN_SYMBOL} is made <ArrowUpRight className="size-3.5" aria-hidden /></a></li>
      </ul>
    </div>
  );
}
