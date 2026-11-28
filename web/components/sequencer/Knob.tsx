"use client";
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

/**
 * A rotary control that steps through a list of values. It is a slider for assistive technology (arrow keys, Home, End, a spoken
 * value) and a drag for a pointer: drag up or right to turn it up. With no `onChange` it is only a dial that shows a value.
 */
export function Knob({
  name, label, index, count, valueText, onChange, realIndex, className,
}: {
  name: string; label: string; index: number; count: number; valueText: string;
  onChange?: (next: number) => void; realIndex?: number; className?: string;
}) {
  const drag = useRef<{ x: number; y: number; at: number } | undefined>(undefined);
  const angle = count > 1 ? -135 + (index / (count - 1)) * 270 : 0;
  const set = (n: number) => onChange?.(Math.max(0, Math.min(count - 1, n)));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onChange) return;
    const k = e.key;
    if (k === "ArrowUp" || k === "ArrowRight") set(index + 1);
    else if (k === "ArrowDown" || k === "ArrowLeft") set(index - 1);
    else if (k === "Home") set(0);
    else if (k === "End") set(count - 1);
    else return;
    e.preventDefault();
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!onChange) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, at: index };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    set(d.at + Math.round((e.clientX - d.x + (d.y - e.clientY)) / 22));
  };
  const up = () => { drag.current = undefined; };
  const changed = realIndex !== undefined && realIndex !== index;
  const interactive = !!onChange;
  return (
    <div className={cn("flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4", className)} data-knob={name}>
      <div
        {...(interactive
          ? { role: "slider", tabIndex: 0, "aria-label": label, "aria-valuemin": 0, "aria-valuemax": Math.max(0, count - 1), "aria-valuenow": index, "aria-valuetext": valueText }
          : { role: "img", "aria-label": `${label} ${valueText}` })}
        onKeyDown={onKey}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className={cn("seq-knob relative size-16 shrink-0 touch-none rounded-full select-none", interactive && "cursor-grab active:cursor-grabbing")}
      >
        <span
          aria-hidden
          className="absolute top-1.5 left-1/2 -ml-0.5 h-5 w-1 origin-[50%_26px] rounded-sm bg-led transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{ transform: `rotate(${angle}deg)` }}
        />
      </div>
      <div className="min-w-0">
        <div aria-hidden className="font-mono text-[1.375rem] leading-none tabular-nums text-ink">{valueText}</div>
        <div aria-hidden className="silk mt-2">
          {label}{changed && <span className="ml-1.5 text-led-ink">· what if</span>}
        </div>
      </div>
    </div>
  );
}
