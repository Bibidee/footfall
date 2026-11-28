import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { EXPLORER, FOOTFALL_ADDRESS, chain } from "@/lib/config";
import { short } from "@/lib/format";

/**
 * The proof, as a spec plate: a lit jade LED beside what is established (and where to check it), an orange one beside what is not.
 * Everything claimed here is either a link to the chain or an honest statement that it is not established.
 */
export function ProofBand() {
  const contract = FOOTFALL_ADDRESS ? `${EXPLORER}/address/${FOOTFALL_ADDRESS}` : undefined;
  const items: { established: boolean; text: string; link?: { href: string; label: string } }[] = [
    { established: true, text: `Live on ${chain.name}, chain ${chain.id}.`, link: contract ? { href: contract, label: FOOTFALL_ADDRESS ? `Contract ${short(FOOTFALL_ADDRESS)}` : "Contract" } : undefined },
    { established: true, text: "Source code verified on the explorer.", link: contract ? { href: `${contract}?tab=contract`, label: "Read the source" } : undefined },
    { established: true, text: "No owner, administrator or upgrade path between the evidence and the payout." },
    { established: false, text: "Not independently audited. Keep deposits small." },
  ];
  return (
    <section aria-labelledby="proof" className="reveal device p-6 md:p-10">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <div className="flex flex-col justify-between gap-6">
          <p className="silk">Spec plate</p>
          <h2 id="proof" className="heading text-4xl md:text-6xl">Every figure on this page can be checked on the chain.</h2>
        </div>
        <ul className="grid content-center gap-x-8 gap-y-5 sm:grid-cols-2">
          {items.map((it) => (
            <li key={it.text} className="flex gap-3.5 rounded-lg bg-white/55 p-4 shadow-well">
              <span aria-hidden className="led mt-[0.4375rem]" data-kind={it.established ? "go" : undefined} />
              <p className="max-w-[34ch]">
                {it.text}
                {it.link && (
                  <>
                    {" "}
                    <Link href={it.link.href} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-0.5 font-semibold">
                      {it.link.label} <ArrowUpRight className="size-4" aria-hidden />
                    </Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-mid">
        <span className="flex items-center gap-2"><span aria-hidden className="led" data-kind="go" /> Established, and where to check it</span>
        <span className="flex items-center gap-2"><span aria-hidden className="led" /> Not established</span>
      </p>
    </section>
  );
}
