"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A counter that rolls: each digit is a column 0-9 that slides into place (transform only, ease-out).
 * It starts at zero on first paint so the number "arrives" once; under reduced motion it simply appears.
 */
export function CountRoll({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  const digits = String(Math.max(0, shown)).split("");
  const target = String(Math.max(0, value));
  return (
    <span className={cn("inline-flex tnum", className)}>
      <span className="sr-only">{target}</span>
      <span aria-hidden className="inline-flex select-none">
        {digits.map((d, i) => (
          <span key={`${digits.length}-${i}`} className="count-cell relative inline-block leading-none" style={{ "--d": Number(d) } as React.CSSProperties}>
            {/* In-flow, invisible digit: gives the cell its width and baseline. The rolling column is generated content, so it never appears in copied or extracted text. */}
            <span className="invisible leading-none">0</span>
          </span>
        ))}
      </span>
    </span>
  );
}
