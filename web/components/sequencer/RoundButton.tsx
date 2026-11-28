import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A round hardware button for the instrument's transport. The accessible name is the label; the icon is decoration. */
export function RoundButton({ label, lit, className, children, ...props }: Omit<ComponentProps<"button">, "aria-label"> & { label: string; lit?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-lit={lit ? "true" : undefined}
      className={cn(
        "seq-btn grid size-[3.375rem] shrink-0 place-items-center rounded-full text-ink select-none",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none [&_svg]:pointer-events-none [&_svg]:size-5",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
