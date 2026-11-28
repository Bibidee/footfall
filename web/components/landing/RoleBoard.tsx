import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { OpenProgramme } from "@/components/programme/OpenProgramme";
import { FEATURED_PROGRAM_ID } from "@/lib/config";
import { cn } from "@/lib/utils";

const action = "inline-flex min-h-11 items-center gap-2 border-2 border-current px-4 font-semibold transition-colors duration-[var(--dur-press)] hover:bg-paper hover:text-ink motion-safe:active:scale-[0.98]";

/**
 * Four ways in, as a board of full-width bands. Each band takes the colour of what that role does in the mechanism:
 * the funder puts the grant in (ink), merchants activate (green), the builder earns (yellow), the reviewer checks the chain (blue).
 */
export function RoleBoard() {
  const bands = [
    { role: "Funder", text: "Define the cohort and the outcome, deposit the grant, and refund what was not earned.", tone: "bg-ink text-paper", body: <Link className={action} href="/create">Create a programme <ArrowRight className="size-4 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden /></Link> },
    { role: "Merchant", text: "Create invoices from the enrolled wallet and share the link or QR code with customers.", tone: "bg-go text-paper", body: <Link className={action} href={`/program/${FEATURED_PROGRAM_ID}/merchant`}>Open the merchant view <ArrowRight className="size-4 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden /></Link> },
    { role: "Builder", text: "Add the checkout helper to your dApp. Earned tiers are paid to your fixed address.", tone: "bg-hivis text-ink", body: <Link className={action} href="/integrate">Read the integration guide <ArrowRight className="size-4 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden /></Link> },
    { role: "Reviewer", text: "Open any programme and inspect the policy, the receipts and the settlement transactions.", tone: "bg-stamp text-paper", body: <div className="bg-paper p-3 text-ink"><OpenProgramme /></div> },
  ];
  return (
    <section aria-labelledby="paths" className="flex flex-col gap-6">
      <h2 id="paths" className="heading text-4xl md:text-5xl">Start where you are</h2>
      <ul className="border-2 border-ink">
        {bands.map((b) => (
          <li key={b.role} className={cn("reveal group grid items-center gap-x-8 gap-y-4 border-b-2 border-ink px-5 py-7 last:border-b-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto] md:px-8", b.tone)}>
            <h3 className="heading text-5xl md:text-6xl">{b.role}</h3>
            <p className="max-w-[44ch] text-base md:text-lg">{b.text}</p>
            <div>{b.body}</div>
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-mid">
        <span className="flex items-center gap-2"><span aria-hidden className="inline-block size-3 bg-ink" /> Ink: puts the grant in</span>
        <span className="flex items-center gap-2"><span aria-hidden className="inline-block size-3 bg-go" /> Green: activates</span>
        <span className="flex items-center gap-2"><span aria-hidden className="inline-block size-3 border border-ink bg-hivis" /> Yellow: earns</span>
        <span className="flex items-center gap-2"><span aria-hidden className="inline-block size-3 bg-stamp" /> Blue: checks the chain</span>
      </p>
    </section>
  );
}
