import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Mark } from "@/components/brand/Mark";
import { Featured } from "@/components/programme/Featured";
import { OpenProgramme } from "@/components/programme/OpenProgramme";
import { Button } from "@/components/ui/button";
import { FEATURED_PROGRAM_ID } from "@/lib/config";

const STEPS = [
  ["Commit", "The funder names the builder, 3 to 50 merchant wallets, the programme window, the minimum payment, the repeat interval and two reward tiers. Terms freeze at funding."],
  ["Deposit", "The funder approves QUSDC, then creates the programme. The whole grant moves into the contract in that one transaction."],
  ["Settle", "Enrolled merchants create invoices. Customers pay through the contract, which checks the payer, the window and that the merchant received exactly the invoice amount."],
  ["Release", "When enough merchants have been paid twice, a set time apart, a tier is earned and anyone can send it to the builder. After the end, tiers that were not earned go back to the funder."],
] as const;

const PROVES = [
  "An enrolled wallet received two separate invoices, each paid in QUSDC through the contract, inside the window.",
  "Each was at or above the minimum, and the second came at least the repeat interval after the first.",
  "Each enrolled wallet counts once. A wallet that was not enrolled cannot create a counted invoice.",
  "The money moved only when the recorded count crossed the agreed threshold.",
];
const DOES_NOT = [
  "That a wallet is a unique person or business.",
  "That a sale was real, or that demand is organic.",
  "That payer and merchant are independent: collusion, reimbursement and off-chain deals are not detected.",
  "That wallet ownership has not changed hands. The funder accepts the cohort and its risks before depositing.",
];

export default function Home() {
  return (
    <div className="flex flex-col gap-20 md:gap-28">
      <section aria-label="Footfall" className="flex flex-col gap-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-12">
          <h1 className="display text-[clamp(3rem,7.2vw,5.75rem)] motion-safe:animate-hero-in">Pay for activation, not for wallet counts.</h1>
          <div className="flex flex-col gap-6 motion-safe:animate-hero-in" style={{ animationDelay: "60ms" }}>
            <p className="text-lg leading-relaxed">
              A funder fixes a cohort of merchant wallets and a payment policy before any activity. The builder is paid only when the contract
              itself records those merchants being paid twice, a set time apart.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/create">Create a programme <ArrowRight aria-hidden /></Link></Button>
              <Button asChild size="lg" variant="quiet"><Link href={`/program/${FEATURED_PROGRAM_ID}`}>See a live programme</Link></Button>
            </div>
          </div>
        </div>
        <Featured />
      </section>

      <section aria-labelledby="how" className="flex flex-col gap-6">
        <h2 id="how" className="heading text-4xl md:text-5xl">How a grant resolves</h2>
        <ol className="border-t border-ink">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="grid gap-x-8 gap-y-2 border-b border-rule py-6 md:grid-cols-[5rem_12rem_1fr]">
              <span aria-hidden className="display text-5xl text-mid">{i + 1}</span>
              <h3 className="heading text-3xl">{title}</h3>
              <p className="max-w-[62ch] text-mid">{body}</p>
            </li>
          ))}
        </ol>
        <p className="max-w-[62ch] text-mid">
          There is no oracle, administrator, worker or upgrade path between the evidence and the payout. The contract that records the payments
          holds the grant and releases it.
        </p>
      </section>

      <section aria-labelledby="bounds" className="flex flex-col gap-6">
        <h2 id="bounds" className="heading text-4xl md:text-5xl">What the contract proves, and what it does not</h2>
        <div className="grid gap-10 border-t border-ink pt-6 md:grid-cols-2 md:gap-16">
          <div>
            <h3 className="heading mb-4 text-2xl">Proves</h3>
            <ul className="flex flex-col gap-3">
              {PROVES.map((t) => <li key={t} className="flex gap-3"><Mark kind="payment" className="mt-1.5" /><span>{t}</span></li>)}
            </ul>
          </div>
          <div>
            <h3 className="heading mb-4 text-2xl">Does not prove</h3>
            <ul className="flex flex-col gap-3">
              {DOES_NOT.map((t) => <li key={t} className="flex gap-3"><Mark kind="enrolled" className="mt-1.5" /><span className="text-mid">{t}</span></li>)}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="paths" className="flex flex-col gap-6">
        <h2 id="paths" className="heading text-4xl md:text-5xl">Start where you are</h2>
        <div className="grid gap-10 border-t border-ink pt-6 md:grid-cols-4 md:gap-8">
          <div className="flex flex-col gap-2">
            <h3 className="heading text-2xl">Funder</h3>
            <p className="text-mid">Define the cohort and the outcome, deposit the grant, and refund what was not earned.</p>
            <Link className="link inline-flex min-h-8 items-center gap-1" href="/create">Create a programme <ArrowRight className="size-4" aria-hidden /></Link>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="heading text-2xl">Merchant</h3>
            <p className="text-mid">Create invoices from the enrolled wallet and share the link or QR code with customers.</p>
            <Link className="link inline-flex min-h-8 items-center gap-1" href={`/program/${FEATURED_PROGRAM_ID}/merchant`}>Open the merchant view <ArrowRight className="size-4" aria-hidden /></Link>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="heading text-2xl">Builder</h3>
            <p className="text-mid">Add the checkout helper to your dApp. Earned tiers are paid to your fixed address.</p>
            <Link className="link inline-flex min-h-8 items-center gap-1" href="/integrate">Read the integration guide <ArrowRight className="size-4" aria-hidden /></Link>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="heading text-2xl">Reviewer</h3>
            <p className="text-mid">Open any programme and inspect the policy, the receipts and the settlement transactions.</p>
            <OpenProgramme />
          </div>
        </div>
      </section>
    </div>
  );
}
