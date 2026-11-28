import { cn } from "@/lib/utils";

/** A status word with a leading LED. It is a label, not a pill: no tint, no outline. */
export function Badge({ children, className, kind }: { children: React.ReactNode; className?: string; kind?: "led" | "go" | "off" }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-semibold", className)}>
      <span aria-hidden className="led" data-kind={kind === "go" ? "go" : kind === "off" ? "off" : undefined} />
      {children}
    </span>
  );
}
