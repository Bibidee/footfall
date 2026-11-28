import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-28 w-full rounded-md border border-input bg-sunk px-3.5 py-2.5 text-ink shadow-well",
        "transition-[background-color,border-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]",
        "placeholder:text-mid focus-visible:border-ink focus-visible:bg-white focus-visible:outline-offset-0",
        "disabled:cursor-not-allowed disabled:text-mid aria-invalid:border-alarm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
