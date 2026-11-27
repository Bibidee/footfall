import * as React from "react";
import { cn } from "@/lib/utils";

/** Inputs are inset: a darker fill than their surface says "type here" without a heavy border. */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-sm border border-input bg-sunk px-3 text-ink md:h-10",
        "transition-[background-color,border-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        "placeholder:text-mid focus-visible:border-ink focus-visible:bg-paper focus-visible:outline-offset-0",
        "disabled:cursor-not-allowed disabled:text-mid aria-invalid:border-alarm",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
