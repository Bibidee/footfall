import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A fault, named plainly, with the way out. Errors do not apologise. */
export function ErrorPanel({ title, children, onRetry, className }: { title: string; children?: ReactNode; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("rounded-lg border-2 border-alarm bg-paper p-5", className)}>
      <h2 className="heading text-2xl text-alarm">{title}</h2>
      {children && <p className="mt-2 max-w-[60ch] text-sm">{children}</p>}
      {onRetry && <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>Read the chain again</Button>}
    </div>
  );
}

/** Quiet inline notice. `warn` is for things the reader must weigh (a lit LED on the left); it is never decoration. */
export function Note({ tone = "plain", children, className }: { tone?: "plain" | "warn"; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-lg px-4 py-3 text-sm", tone === "warn" ? "plate" : "border border-rule bg-paper text-mid", className)}>
      {tone === "warn" && <span aria-hidden className="led mt-[0.3125rem]" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
