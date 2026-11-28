import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Mark } from "@/components/brand/Mark";
import { OpenProgramme } from "@/components/programme/OpenProgramme";
import { FEATURED_PROGRAM_ID, FOOTFALL_ADDRESS } from "@/lib/config";
import { short } from "@/lib/format";

const arrow = <ArrowRight className="size-4 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] group-hover/card:translate-x-1 motion-reduce:transition-none" aria-hidden />;
const action = "inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-ink px-5 font-semibold transition-colors duration-[var(--dur-press)] hover:bg-ink hover:text-primary-foreground motion-safe:active:scale-[0.98]";

/** Each role is drawn with the part of the instrument it touches, in the product's own alphabet. */
function Sketch({ role }: { role: string }) {
  if (role === "Funder") {
    return (
      <div className="flex items-center gap-1.5">
        <Mark kind="enrolled" className="h-7 w-5" /><Mark kind="enrolled" className="h-7 w-5" /><Mark kind="enrolled" className="h-7 w-5" />
        <span aria-hidden className="ml-2 h-2 w-16 rounded-full hatch-soft opacity-70" />
      </div>
    );
  }
  if (role === "Builder") {
    return <div aria-hidden className="h-2 w-28 overflow-hidden rounded-full bg-lcd"><div className="h-full w-full rounded-full bg-hivis" /></div>;
  }
  if (role === "Customer") {
    return <div aria-hidden className="lcd inline-flex items-center gap-2 px-3 py-1.5 text-xs text-lcd-soft"><span className="led" />Approve, then pay</div>;
  }
  if (role === "Merchant") {
    return (
      <div className="flex items-center gap-2">
        <Mark kind="payment" className="h-7 w-5" />
        <span aria-hidden className="interval h-0.5 w-12" />
        <Mark kind="activated" className="h-7 w-5" />
      </div>
    );
  }
  return (
    <div aria-hidden className="lcd inline-block px-3 py-1.5 text-xs text-lcd-soft">
      {FOOTFALL_ADDRESS ? short(FOOTFALL_ADDRESS) : "0x…"}
    </div>
  );
}

/**
 * Five participants, five plates. Each shows the part of the mechanism that role touches: the funder fixes a cohort of wells and locks a
 * deposit, the builder earns (yellow), the merchant is paid twice a set time apart, the customer approves and pays, the reviewer reads the chain.
 */
export function RoleBoard() {
  const bands = [
    { role: "Funder", text: "Define the cohort and the outcome, deposit the grant, and refund what was not earned.", body: <Link className={action} href="/create">Create a programme {arrow}</Link> },
    { role: "Builder", text: "Add the checkout helper to your dApp. Earned tiers are paid to your fixed address.", body: <Link className={action} href="/integrate">Read the integration guide {arrow}</Link> },
    { role: "Merchant", text: "Create invoices from the enrolled wallet and share the link or QR code with customers.", body: <Link className={action} href="/app/merchant">Open the merchant workspace {arrow}</Link> },
    { role: "Customer", text: "Open a payment link, approve exactly the invoice amount, pay, and keep a receipt that links to the transaction.", body: <Link className={action} href={`/pay/${FEATURED_PROGRAM_ID}/1`}>See a receipt {arrow}</Link> },
    { role: "Reviewer", text: "Open any programme and inspect the policy, the receipts and the settlement transactions.", body: <OpenProgramme /> },
  ];
  return (
    <section aria-labelledby="paths" className="flex flex-col gap-6">
      <h2 id="paths" className="heading text-4xl md:text-5xl">Start where you are</h2>
      <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {bands.map((b) => (
          <li key={b.role} className="reveal plate group/card flex flex-col gap-5 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="heading text-5xl">{b.role}</h3>
              <div className="flex h-9 items-center"><Sketch role={b.role} /></div>
            </div>
            <p className="max-w-[44ch] grow text-base">{b.text}</p>
            <div>{b.body}</div>
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-mid">
        <span className="flex items-center gap-2"><Mark kind="enrolled" className="h-4 w-3" /> Funder: fixes the cohort and deposits</span>
        <span className="flex items-center gap-2"><span aria-hidden className="inline-block h-2 w-5 rounded-full bg-hivis" /> Builder: earns</span>
        <span className="flex items-center gap-2"><Mark kind="activated" className="h-4 w-3" /> Merchant: is paid twice, a set time apart</span>
        <span className="flex items-center gap-2"><span aria-hidden className="led" /> Customer: pays; Reviewer: checks the chain</span>
      </p>
    </section>
  );
}
