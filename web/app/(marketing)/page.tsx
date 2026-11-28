import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FeaturedProvider } from "@/components/landing/FeaturedProvider";
import { ActivityTicker } from "@/components/landing/ActivityTicker";
import { Bounds } from "@/components/landing/Bounds";
import { Explainer } from "@/components/landing/Explainer";
import { FinalCta } from "@/components/landing/FinalCta";
import { HeroStage } from "@/components/landing/HeroStage";
import { LiveProgramme } from "@/components/landing/LiveProgramme";
import { Problem } from "@/components/landing/Problem";
import { ProofBand } from "@/components/landing/ProofBand";
import { RoleBoard } from "@/components/landing/RoleBoard";
import { Button } from "@/components/ui/button";
import { FEATURED_PROGRAM_ID } from "@/lib/config";

export default function Home() {
  return (
    <FeaturedProvider>
    <div className="flex flex-col gap-20 md:gap-28">
      <section aria-label="Footfall" className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-12">
        <div className="flex flex-col gap-8 lg:pt-2">
          <h1 className="display text-[clamp(3.25rem,7.2vw,6.75rem)] motion-safe:animate-hero-in">Pay for <em className="text-led not-italic">activation,</em> not for wallet counts.</h1>
          <div className="flex flex-col gap-6 motion-safe:animate-hero-in" style={{ animationDelay: "60ms" }}>
            <p className="max-w-[44ch] text-lg leading-relaxed">
              <b className="font-semibold">Stop funding promises. Start funding progress.</b> A funder fixes a cohort of merchant wallets and a payment policy
              before any activity, and the builder is paid only when the contract itself records those merchants being paid twice, a set time apart.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" className="max-sm:w-full"><Link href="/create">Create a programme <ArrowRight aria-hidden /></Link></Button>
              <Button asChild size="lg" variant="outline" className="max-sm:w-full"><Link href={`/program/${FEATURED_PROGRAM_ID}`}>Explore a live programme</Link></Button>
            </div>
          </div>
        </div>
        <HeroStage />
      </section>

      <ActivityTicker />
      <ProofBand />
      <Problem />
      <Explainer />
      <LiveProgramme />
      <RoleBoard />
      <Bounds />
      <FinalCta />
    </div>
    </FeaturedProvider>
  );
}
