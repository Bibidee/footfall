import * as React from "react";
import { cn } from "@/lib/utils";

/** Inputs are wells: recessed into the panel, with an edge line for the boundary. Focus lifts the well to white. */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-md border border-input bg-sunk px-3.5 text-ink shadow-well md:h-10",
        "transition-[background-color,border-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        "placeholder:text-mid focus-visible:border-ink focus-visible:bg-white focus-visible:outline-offset-0",
        "disabled:cursor-not-allowed disabled:text-mid aria-invalid:border-alarm",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
