import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden className={cn("rounded-sm bg-rule/70 motion-safe:animate-pulse-slow", className)} {...props} />;
}

export { Skeleton };
