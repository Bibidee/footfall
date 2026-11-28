"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Code on a display: dark, in a focusable, scrollable region (keyboard users can scroll it) with a copy control. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="lcd relative">
      <pre translate="no" tabIndex={0} aria-label={label} className="overflow-x-auto rounded-md p-4 pr-14 font-mono text-[0.8125rem] leading-relaxed whitespace-pre text-lcd-soft">
        <code>{code}</code>
      </pre>
      <Button
        variant="quiet"
        size="icon-sm"
        className="absolute top-2 right-2 border-lcd-mid text-lcd-soft hover:border-lcd-soft hover:bg-white/10"
        aria-label={copied ? "Copied" : `Copy ${label}`}
        onClick={async () => {
          try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard unavailable */ }
        }}
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </Button>
    </div>
  );
}
