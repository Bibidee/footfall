import { cn } from "@/lib/utils";

export type MarkKind = "enrolled" | "payment" | "activated" | "extra";

/**
 * The four marks of the ledger. They are the product's alphabet, drawn as the parts of the instrument:
 * an empty well = enrolled wallet, a pad lit orange = payment recorded, a pad lit with a ringed jade LED = activated
 * (second payment after the repeat interval), a bare grey LED = payment that does not qualify.
 * Colour only reinforces: the pad, the ring and the well say it first. Styles live in globals.css (.mark).
 */
export function Mark({ kind, className }: { kind: MarkKind; className?: string }) {
  return <span aria-hidden data-mark={kind} className={cn("mark", className)} />;
}

/** The product idea as a logo: four step pads, the first lit, the last lit with the activation ring. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 76 24" className={cn("h-[22px] w-[70px]", className)} fill="none">
      <rect x="2" y="3" width="14" height="18" rx="4.5" fill="#ff5a1f" />
      <rect x="22" y="3" width="14" height="18" rx="4.5" fill="#d6d2c6" />
      <rect x="40" y="3" width="14" height="18" rx="4.5" fill="#d6d2c6" />
      <rect x="58" y="3" width="14" height="18" rx="4.5" fill="#0b8a5f" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span translate="no" className={cn("inline-flex items-center gap-3", className)}>
      <LogoMark />
      <span className="display text-[1.875rem] leading-none">Footfall</span>
    </span>
  );
}
