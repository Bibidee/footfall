"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** True when the visitor asked for less motion. Server render assumes motion is fine and corrects on mount. */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Becomes true the first time the element is at least `threshold` visible, and stays true. */
export function useSeen(ref: RefObject<Element | null>, threshold = 0.3) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, seen, threshold]);
  return seen;
}

export type ReplayStatus = "idle" | "playing" | "done";

/**
 * Advances a programme's replay one recorded moment at a time. For each moment the playhead first travels to it (`playMs`, longer
 * for longer quiet stretches) and the moment is revealed when it arrives. It starts once, when `armed`; with reduced motion it
 * shows the finished state at once. New moments arriving after it finished (the page refreshes every 20 s) just extend the end.
 */
export function useReplay({ times, delays, armed }: { times: readonly number[]; delays: readonly number[]; armed: boolean }) {
  const count = times.length;
  const reduced = usePrefersReducedMotion();
  const [step, setStep] = useState(0);
  const [playhead, setPlayhead] = useState<number | undefined>(undefined);
  const [playMs, setPlayMs] = useState(0);
  const [status, setStatus] = useState<ReplayStatus>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ times, delays, count });
  latest.current = { times, delays, count };

  const stop = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = undefined; }, []);
  /** Stops the replay and shows the finished programme at once. */
  const skip = useCallback(() => { stop(); setPlayMs(0); setStatus("done"); }, [stop]);

  const run = useCallback(() => {
    stop();
    setStep(0); setPlayhead(undefined); setPlayMs(0); setStatus("playing");
    let i = 0;
    const next = () => {
      const { times: ts, delays: ds, count: n } = latest.current;
      if (i >= n) { setStatus("done"); setPlayMs(0); return; }
      const d = ds[i] ?? 600;
      setPlayMs(d);
      setPlayhead(ts[i]);                               // the line travels to the moment...
      timer.current = setTimeout(() => { i += 1; setStep(i); next(); }, d); // ...and the moment appears as it arrives
    };
    timer.current = setTimeout(next, 700);
  }, [stop]);

  const started = useRef(false);
  useEffect(() => {
    if (!armed || started.current) return;
    started.current = true;
    if (reduced) { setStatus("done"); return; }
    run();
  }, [armed, reduced, run]);
  useEffect(() => () => stop(), [stop]);

  const finished = status === "done" || reduced;
  return {
    step: finished ? count : Math.min(step, count),
    playhead: finished ? undefined : playhead,
    playMs,
    status: reduced && armed ? ("done" as ReplayStatus) : status,
    playing: status === "playing" && !reduced,
    canReplay: !reduced && status === "done",
    replay: run,
    skip,
  };
}
