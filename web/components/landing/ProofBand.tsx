import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { EXPLORER, FOOTFALL_ADDRESS, chain } from "@/lib/config";
import { short } from "@/lib/format";

/** A mark in the band's own ink: filled for what is established, hollow for what is not. */
function Square({ filled }: { filled: boolean }) {
  return <span aria-hidden className={filled ? "mt-1.5 inline-block size-3.5 shrink-0 bg-paper" : "mt-1.5 inline-block size-3.5 shrink-0 border-[1.5px] border-paper"} />;
}

/**
 * Stamp blue is the colour of evidence on the chain, so it owns the band that says what can be checked and where.
 * Everything claimed here is either a link to the chain or an honest statement that it is not established.
 */
export function ProofBand() {
  const contract = FOOTFALL_ADDRESS ? `${EXPLORER}/address/${FOOTFALL_ADDRESS}` : undefined;
  const items: { filled: boolean; text: string; link?: { href: string; label: string } }[] = [
    { filled: true, text: `Live on ${chain.name}, chain ${chain.id}.`, link: contract ? { href: contract, label: FOOTFALL_ADDRESS ? `Contract ${short(FOOTFALL_ADDRESS)}` : "Contract" } : undefined },
    { filled: true, text: "Source code verified on the explorer.", link: contract ? { href: `${contract}?tab=contract`, label: "Read the source" } : undefined },
    { filled: true, text: "No owner, administrator or upgrade path between the evidence and the payout." },
    { filled: false, text: "Not independently audited. Keep deposits small." },
  ];
  return (
    <section aria-labelledby="proof" className="reveal border-2 border-ink bg-stamp p-6 text-paper md:p-10">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <h2 id="proof" className="heading text-4xl md:text-6xl">Every figure on this page can be checked on the chain.</h2>
        <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {items.map((it) => (
            <li key={it.text} className="flex gap-3">
              <Square filled={it.filled} />
              <p className="max-w-[34ch]">
                {it.text}
                {it.link && (
                  <>
                    {" "}
                    <Link href={it.link.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold underline underline-offset-4 hover:decoration-2">
                      {it.link.label} <ArrowUpRight className="size-4" aria-hidden />
                    </Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
