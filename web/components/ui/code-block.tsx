"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Code in a focusable, scrollable region (keyboard users can scroll it) with a copy control. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative border border-ink bg-paper">
      <pre translate="no" tabIndex={0} aria-label={label} className="overflow-x-auto p-4 pr-14 font-mono text-[0.8125rem] leading-relaxed whitespace-pre">
        <code>{code}</code>
      </pre>
      <Button
        variant="quiet"
        size="icon-sm"
        className="absolute top-2 right-2"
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
