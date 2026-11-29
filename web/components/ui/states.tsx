import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A fault, named plainly, with the way out. Errors do not apologise. */
export function ErrorPanel({ title, children, onRetry, className, level = 2 }: { title: string; children?: ReactNode; onRetry?: () => void; className?: string; /** 1 when the panel is the whole page (a programme or invoice that does not exist): every page needs its h1. */ level?: 1 | 2 }) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div role="alert" className={cn("rounded-lg border-2 border-alarm bg-paper p-5", className)}>
      <Heading className="heading text-2xl text-alarm">{title}</Heading>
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

/** Nothing here yet: says so, says why it matters, and offers the next step. */
export function EmptyState({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("plate flex flex-col items-start gap-3 rounded-xl p-6 md:p-8", className)}>
      <div aria-hidden className="flex gap-1.5">
        <span className="mark" data-mark="enrolled" /><span className="mark" data-mark="enrolled" /><span className="mark" data-mark="enrolled" />
      </div>
      <h2 className="heading text-3xl">{title}</h2>
      {children && <div className="max-w-[60ch] text-mid">{children}</div>}
      {action && <div className="mt-1 flex flex-wrap gap-3">{action}</div>}
    </div>
  );
}
