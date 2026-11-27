import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

/**
 * Footfall button. Derived from the shadcn/ui button and re-skinned to the Tally system:
 * 2px radius, borders instead of shadows, a press scale of .97, and a hi-vis variant reserved for
 * "claim earned money". Only named properties are transitioned (never `all`).
 */
const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-sm border text-sm font-semibold whitespace-nowrap select-none",
    "transition-[background-color,color,border-color,transform] duration-[var(--dur-press)] ease-[var(--ease-out)]",
    "motion-safe:active:scale-[0.97] disabled:pointer-events-none disabled:border-rule disabled:bg-sunk disabled:text-mid",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: "border-ink bg-ink text-paper hover:bg-ink/85",
        hivis: "border-ink bg-hivis text-ink hover:bg-[color-mix(in_oklab,var(--hivis),white_22%)]",
        outline: "border-ink bg-transparent text-ink hover:bg-ink hover:text-paper",
        quiet: "border-edge bg-transparent text-ink hover:border-ink hover:bg-sunk",
        ghost: "border-transparent bg-transparent text-ink hover:bg-sunk",
        alarm: "border-alarm bg-transparent text-alarm hover:bg-alarm hover:text-paper",
        link: "border-transparent bg-transparent p-0 text-stamp underline underline-offset-4 hover:decoration-2",
      },
      size: {
        default: "h-11 px-4 md:h-10",
        sm: "h-10 px-3 md:h-9",
        lg: "h-12 px-6 text-base",
        icon: "size-11 md:size-10",
        "icon-sm": "size-10 md:size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { Button, buttonVariants };
