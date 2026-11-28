import { cn } from "@/lib/utils";

export type MarkKind = "enrolled" | "payment" | "activated" | "extra";

/**
 * The four marks of the ledger. They are the product's alphabet:
 * hollow square = enrolled wallet, filled square = payment recorded, ringed green square = activated
 * (second payment after the repeat interval), small square = payment that does not qualify.
 * Colour only reinforces: the ring and the shape say it first.
 */
const SHAPES: Record<MarkKind, string> = {
  enrolled: "size-3.5 border-[1.5px] border-ink",
  payment: "size-3.5 bg-ink",
  activated: "size-3.5 bg-go outline outline-[1.5px] outline-offset-[3px] outline-ink",
  extra: "size-2 bg-mid",
};

export function Mark({ kind, className }: { kind: MarkKind; className?: string }) {
  return <span aria-hidden className={cn("inline-block shrink-0 align-middle", SHAPES[kind], className)} />;
}

/** The product idea as a logo: payment, the repeat interval, payment that activates. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 46 18" className={cn("h-[18px] w-[46px]", className)} fill="none">
      <rect x="1" y="4" width="10" height="10" fill="currentColor" />
      <path d="M14.5 9h14" stroke="currentColor" strokeWidth="1.6" strokeDasharray="1.2 3" />
      <rect x="33" y="4" width="10" height="10" fill="currentColor" />
      <rect x="30.75" y="1.75" width="14.5" height="14.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span translate="no" className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="display text-[1.75rem] leading-none">Footfall</span>
    </span>
  );
}
