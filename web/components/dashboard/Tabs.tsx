"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TabDef = { id: string; label: string };

/**
 * The active tab, kept in the address bar's #fragment so a tab can be linked to and reloaded. It starts on `fallback` for both the
 * server's HTML and the browser's first render, then reads the fragment once mounted, so the two always agree.
 */
export function useHashTab(ids: readonly string[], fallback: string): [string, (id: string) => void] {
  const [active, setActive] = useState(fallback);
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace(/^#/, "");
      if (ids.includes(h)) setActive(h);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [ids]);
  const set = useCallback((id: string) => {
    setActive(id);
    try { window.history.replaceState(null, "", `#${id}`); } catch { /* a sandboxed frame: the tab still changes */ }
  }, []);
  return [active, set];
}

/** An accessible tab list: arrow keys, Home and End move between tabs; the active tab is the only one in the tab order. Scrolls sideways on a phone. */
export function TabList({ tabs, active, onChange, label, idPrefix = "tab" }: { tabs: readonly TabDef[]; active: string; onChange: (id: string) => void; label: string; idPrefix?: string }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (e: KeyboardEvent, i: number) => {
    const last = tabs.length - 1;
    const to = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    onChange(tabs[to].id);
    refs.current[tabs[to].id]?.focus();
  };
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="tablist" aria-label={label} className="flex w-max min-w-full gap-1 border-b border-rule">
        {tabs.map((t, i) => {
          const on = t.id === active;
          return (
            <button
              key={t.id} ref={(el) => { refs.current[t.id] = el; }}
              type="button" role="tab" id={`${idPrefix}-${t.id}`} aria-selected={on} aria-controls={`${idPrefix}-panel-${t.id}`} tabIndex={on ? 0 : -1} data-tab={t.id}
              onClick={() => onChange(t.id)} onKeyDown={(e) => move(e, i)}
              className={cn(
                "relative -mb-px whitespace-nowrap border-b-[3px] px-4 py-3 text-sm font-semibold",
                "transition-[border-color,background-color] duration-[var(--dur-fast)]",
                on ? "border-ink text-ink" : "border-transparent text-mid hover:bg-sunk hover:text-ink",
              )}
            >
              {t.label}
              {on && <span aria-hidden className="led absolute top-3 right-1.5 size-1.5" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TabPanel({ id, active, idPrefix = "tab", children }: { id: string; active: string; idPrefix?: string; children: ReactNode }) {
  if (id !== active) return null;
  return (
    <div role="tabpanel" id={`${idPrefix}-panel-${id}`} aria-labelledby={`${idPrefix}-${id}`} tabIndex={0} className="pt-8 outline-offset-4 md:pt-10" data-panel={id}>
      {children}
    </div>
  );
}
