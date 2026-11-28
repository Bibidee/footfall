import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The last prompt: one plain sentence and the two ways in. */
export function FinalCta() {
  return (
    <section aria-labelledby="start" className="device flex flex-wrap items-center justify-between gap-x-10 gap-y-6 p-7 md:p-12">
      <div className="max-w-[40ch]">
        <h2 id="start" className="heading text-4xl md:text-6xl">Fund one outcome. Check it yourself.</h2>
        <p className="mt-4 text-lg text-mid">Create a programme in a few guided steps, or open any existing one and read the evidence. No wallet is needed to inspect.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg"><Link href="/create">Create a programme <ArrowRight aria-hidden /></Link></Button>
        <Button asChild size="lg" variant="outline"><Link href="/programmes">Explore programmes</Link></Button>
      </div>
    </section>
  );
}
