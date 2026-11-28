import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { txUrl } from "@/lib/config";
import { cn } from "@/lib/utils";

export type ReceiptField = { label: string; value: ReactNode };

/**
 * The evidence object: a slip of paper whose bottom edge is torn. Everything on it is read from
 * contract state and events; nothing is typed in by hand.
 */
export function Receipt({
  title, fields, tx, className, note,
}: { title: string; fields: ReceiptField[]; tx?: string; className?: string; note?: ReactNode }) {
  return (
    <article className={cn("receipt bg-white px-4 pt-4 pb-7 shadow-plate", className)}>
      <h3 className="heading text-2xl">{title}</h3>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-sm">
        {fields.map((f) => (
          <div key={f.label} className="contents">
            <dt className="text-mid">{f.label}</dt>
            <dd className="font-mono text-[0.8125rem] break-words">{f.value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-3 text-sm text-mid">{note}</p>}
      {tx && (
        <a className="link mt-3 inline-flex min-h-8 items-center gap-1 text-sm" href={txUrl(tx)} target="_blank" rel="noreferrer">
          View transaction <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      )}
    </article>
  );
}
