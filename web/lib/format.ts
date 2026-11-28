import { formatUnits, parseUnits } from "viem";
import { TOKEN_SYMBOL } from "./config";

/** Plain decimal text (no grouping), safe to put back into an input. */
export const fmtTokenPlain = (v: bigint) => {
  const s = formatUnits(v, 6);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
};
const NF = new Intl.NumberFormat("en-US");
/**
 * For reading: thousands grouped by Intl.NumberFormat. The locale is fixed to en-US on purpose: money
 * must not change meaning between "1,234" and "1.234" across readers, and it keeps server and client text identical.
 */
export const fmtToken = (v: bigint) => {
  const [int, frac] = fmtTokenPlain(v).split(".");
  return frac ? `${NF.format(BigInt(int))}.${frac}` : NF.format(BigInt(int));
};
/** Amount with its unit, joined by a no-break space so "20 mUSDC" never splits across lines. */
export const fmtAmount = (v: bigint, symbol = TOKEN_SYMBOL) => `${fmtToken(v)}\u00A0${symbol}`;
export const parseToken = (s: string): bigint | undefined => {
  if (!/^\d+(\.\d{1,6})?$/.test(s.trim())) return undefined;
  return parseUnits(s.trim(), 6);
};
/** A native-token (gas) amount for reading: up to 5 decimals, "<0.00001" for dust, "0" for none. */
export const fmtNative = (wei: bigint, decimals = 18, places = 5) => {
  if (wei === 0n) return "0";
  const [i, f = ""] = formatUnits(wei, decimals).split(".");
  const frac = f.slice(0, places).replace(/0+$/, "");
  if (i === "0" && frac === "") return `<0.${"0".repeat(places - 1)}1`;
  return frac ? `${NF.format(BigInt(i))}.${frac}` : NF.format(BigInt(i));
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

export const fmtClock = (t: number) => new Date(t * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
export const fmtDay = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const fmtStamp = (t: number | bigint) =>
  new Date(Number(t) * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
/** "1 h 02 m" style span between two timestamps. */
export function fmtSpan(secs: number) {
  const s = Math.max(0, Math.round(secs));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${String(m).padStart(2, "0")} m`;
  if (m) return `${m} m ${String(r).padStart(2, "0")} s`;
  return `${r} s`;
}
