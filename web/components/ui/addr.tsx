import { addrUrl } from "@/lib/config";
import { short } from "@/lib/format";

/** An address as monospace text that links to the explorer. Shortened by default; the full value is in the title. */
export function Addr({ a, full }: { a: string; full?: boolean }) {
  return (
    <a translate="no" href={addrUrl(a)} target="_blank" rel="noreferrer" title={a} className={`font-mono text-[0.8125rem] underline decoration-rule underline-offset-4 hover:decoration-ink${full ? " break-all" : ""}`}>
      {full ? a : short(a)}
    </a>
  );
}
