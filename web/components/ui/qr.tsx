"use client";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** QR code for a payment link. The encoder is loaded on demand so it never weighs on the first paint. */
export function Qr({ value, size = 168 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let alive = true;
    const css = getComputedStyle(document.documentElement);
    const dark = css.getPropertyValue("--ink").trim() || "#121515";
    const light = css.getPropertyValue("--paper").trim() || "#f4f3ee";
    import("qrcode").then((m) => m.toDataURL(value, { margin: 1, width: size * 2, color: { dark, light } }).then((u) => alive && setSrc(u)));
    return () => { alive = false; };
  }, [value, size]);
  if (!src) return <Skeleton style={{ width: size, height: size }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={size} height={size} alt="QR code for the payment link" className="border border-ink" />;
}
