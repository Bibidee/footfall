/** Where things sit on a programme's time axis. Shared by the programme ledger and the landing page's stage. */

const STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 2592000];

export function offsetLabel(secs: number) {
  if (secs >= 86400) return `+${secs / 86400} d`;
  if (secs >= 3600) return `+${secs / 3600} h`;
  return `+${secs / 60} min`;
}

/** Ticks relative to the programme start; the first and last carry absolute times. */
export function axisTicks(start: number, end: number) {
  const span = end - start;
  const step = STEPS.find((s) => span / s <= 6) ?? STEPS[STEPS.length - 1];
  const ticks: { at: number; label: string }[] = [];
  for (let t = start + step; t < end - step / 3; t += step) ticks.push({ at: t, label: offsetLabel(t - start) });
  return ticks;
}

/** A moment as a percentage of the window, clamped to the window. */
export const pctOf = (t: number, start: number, end: number) => Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));
