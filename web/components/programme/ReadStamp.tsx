"use client";
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** How fresh the data is, and a way to read the chain again. A page that claims to be read from the chain should say when. */
export function ReadStamp({ fetchedAt, refreshing, onRefresh }: { fetchedAt: number; refreshing: boolean; onRefresh: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(id); }, []);
  const secs = Math.max(0, Math.round((now - fetchedAt) / 1000));
  const ago = secs < 5 ? "just now" : secs < 60 ? `${secs} s ago` : `${Math.floor(secs / 60)} min ago`;
  return (
    <span className="inline-flex items-center gap-1 text-sm text-mid">
      <span>{refreshing ? "Reading the chain…" : `Read from the chain ${ago}`}</span>
      <Button variant="ghost" size="icon-sm" onClick={onRefresh} disabled={refreshing} aria-label="Read the chain again">
        <RefreshCw className={cn("size-4", refreshing && "motion-safe:animate-spin")} aria-hidden />
      </Button>
    </span>
  );
}
