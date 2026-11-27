import { formatUnits, parseUnits } from "viem";

export const fmtToken = (v: bigint) => {
  const s = formatUnits(v, 6);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
};
export const parseToken = (s: string): bigint | undefined => {
  if (!/^\d+(\.\d{1,6})?$/.test(s.trim())) return undefined;
  return parseUnits(s.trim(), 6);
};
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const fmtTime = (t: bigint | number) =>
  new Date(Number(t) * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const fmtDuration = (secs: number) => {
  if (secs % 86400 === 0) return `${secs / 86400} day${secs === 86400 ? "" : "s"}`;
  if (secs % 3600 === 0) return `${secs / 3600} hour${secs === 3600 ? "" : "s"}`;
  if (secs % 60 === 0) return `${secs / 60} minute${secs === 60 ? "" : "s"}`;
  return `${secs} seconds`;
};
