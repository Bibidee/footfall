"use client";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A panel that opens and closes with an interruptible transition (see .disclosure in globals.css).
 * Content mounts on first open and stays mounted so the close can animate. While closed it is
 * visibility:hidden, so it is out of the tab order and the accessibility tree.
 */
export function Disclosure({ open, id, instant, children, className }: { open: boolean; id: string; instant?: boolean; children: ReactNode; className?: string }) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => { if (open) setMounted(true); }, [open]);
  return (
    <div id={id} className={cn("disclosure", open && "is-open", instant && "no-anim", className)}>
      <div className="min-h-0 overflow-hidden">{mounted && children}</div>
    </div>
  );
}
