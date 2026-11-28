import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * A labelled control with one line of help or one error under it. The control must carry `id` and `aria-describedby={`${id}-msg`}`;
 * the message sits in a polite live region, so a new error is read once without interrupting the person typing.
 */
export function Field({ id, label, hint, error, children, className }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      <div id={`${id}-msg`} aria-live="polite" className={cn("min-h-5 text-sm", error ? "text-alarm" : "text-mid")}>{error ?? hint}</div>
    </div>
  );
}
