import { Check } from "lucide-react";
import { STAGES } from "@/lib/wizard";
import { cn } from "@/lib/utils";

/**
 * The six stages as a row of step keys, like the steps of the sequencer: the current one is lit, finished ones carry a jade ring and a
 * check, and later ones are recessed. A stage can be opened once every stage before it is complete; finished ones can always be reopened.
 */
export function Stepper({ current, reach, onGo }: { current: number; /** Highest stage that can be opened now. */ reach: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Programme creation stages" className="plate rounded-xl p-3 md:p-4">
      <ol className="flex items-start gap-1 md:gap-2">
        {STAGES.map((s, i) => {
          const done = i < reach;
          const open = i <= reach;
          const state = i === current ? "current" : done ? "done" : open ? "open" : "locked";
          return (
            <li key={s.id} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center" data-stage={s.id} data-state={state}>
              <button
                type="button"
                onClick={() => onGo(i)}
                disabled={!open}
                aria-current={i === current ? "step" : undefined}
                aria-label={`Stage ${i + 1} of ${STAGES.length}: ${s.title}${state === "done" ? ", complete" : state === "locked" ? ", locked until the earlier stages are complete" : ""}`}
                className={cn(
                  "relative grid h-11 w-full max-w-[3.25rem] place-items-center rounded-[28%] border-2 font-display text-lg font-bold",
                  "transition-[transform,box-shadow] duration-[var(--dur-press)] ease-[var(--ease-out)] motion-safe:active:scale-95 disabled:pointer-events-none",
                  state === "current" && "border-ink bg-ink text-primary-foreground shadow-raised",
                  state === "done" && "border-go bg-white text-go-ink",
                  state === "open" && "border-ink bg-white text-ink hover:bg-sunk",
                  state === "locked" && "border-rule bg-sunk text-mid shadow-well",
                )}
              >
                {state === "done" ? <Check aria-hidden className="size-5" strokeWidth={3} /> : i + 1}
                {state === "current" && <span aria-hidden className="led absolute -bottom-1 left-1/2 -translate-x-1/2" />}
              </button>
              <span className={cn("hidden text-xs leading-tight md:block", state === "current" ? "font-semibold text-ink" : "text-mid")}>{s.short}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-center text-sm font-semibold md:hidden" aria-hidden>
        Stage {current + 1} of {STAGES.length}: {STAGES[current].title}
      </p>
    </nav>
  );
}
