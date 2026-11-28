"use client";
import { MarketingShell } from "@/components/shell/MarketingShell";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <MarketingShell>
      <div role="alert" className="flex flex-col gap-6">
        <h1 className="display text-[clamp(3rem,9vw,6.5rem)]">Something broke here.</h1>
        <p className="max-w-[56ch] text-lg">The page failed to render. Nothing was sent to the chain. Try again; if it keeps happening, reload.</p>
        <Button size="lg" onClick={reset}>Try again</Button>
      </div>
    </MarketingShell>
  );
}
