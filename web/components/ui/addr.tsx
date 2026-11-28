import { addrUrl } from "@/lib/config";
import { short } from "@/lib/format";

/** An address as monospace text that links to the explorer. Shortened by default; the full value is in the title. */
export function Addr({ a, full }: { a: string; full?: boolean }) {
  return (
    <a translate="no" href={addrUrl(a)} target="_blank" rel="noreferrer" title={a} className={`link font-mono text-[0.8125rem]${full ? " break-all" : ""}`}>
      {full ? a : short(a)}
    </a>
  );
}
