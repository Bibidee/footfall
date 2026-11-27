import { cn } from "@/lib/utils";

/** A status word with a leading square. It is a label, not a pill: no rounding, no tint. */
export function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-semibold", className)}>
      <span aria-hidden className="size-2.5 bg-ink" />
      {children}
    </span>
  );
}
