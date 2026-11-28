import type { ReactNode } from "react";

/** The top of an application page: one heading, one plain sentence, and the page's main action. Restrained on purpose: the data below is the point. */
export function PageHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 md:mb-10">
      <div className="min-w-0 max-w-[62ch]">
        <h1 className="heading text-[clamp(2.25rem,5vw,3.5rem)]">{title}</h1>
        {children && <p className="mt-3 text-lg leading-relaxed text-mid">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}
