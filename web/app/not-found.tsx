import Link from "next/link";
import { MarketingShell } from "@/components/shell/MarketingShell";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <MarketingShell>
      <div className="flex flex-col gap-6">
        <h1 className="display text-[clamp(3rem,9vw,6.5rem)]">No such page.</h1>
        <p className="max-w-[56ch] text-lg">The address does not match anything in Footfall. Programme links look like /program/1, and payment links like /pay/1/1.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg"><Link href="/">Back to the overview</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/programmes">Explore programmes</Link></Button>
        </div>
      </div>
    </MarketingShell>
  );
}
