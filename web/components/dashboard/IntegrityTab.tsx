"use client";
import Link from "next/link";
import { IntegrityView } from "@/components/integrity/IntegrityView";
import type { ProgramView } from "@/lib/data";

/** The integrity analysis inside the dashboard. The same view has its own page, for linking to and printing. */
export function IntegrityTab({ v }: { v: ProgramView }) {
  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-mid">How the qualifying payments are distributed, with the evidence behind every number. Observations, not verdicts. <Link className="link" href={`/program/${v.id}/integrity`}>Open this analysis as its own page</Link>.</p>
      <IntegrityView v={v} />
    </div>
  );
}
