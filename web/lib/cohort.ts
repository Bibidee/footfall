import { getAddress, isAddress, type Address } from "viem";
import { normaliseQieName, type NameResolution } from "./qieid";

/**
 * The merchant cohort as a funder types it: wallet addresses and QIE IDs, one entry per wallet. This module turns the raw entries into
 * a verdict per line and the exact address list the contract will receive. It is pure (no network, no clock): QIE ID answers are passed
 * in. The contract is the authority; the checks here only catch, before anything is signed, what the contract would refuse.
 *
 * What a verdict does NOT say: that the wallet belongs to a real merchant, or that the merchant agreed to be listed. An address
 * is just an address. Footfall cannot know either, and the interface never claims it does.
 */

/** Footfall.MIN_ROSTER and Footfall.MAX_ROSTER (public constants on the contract). */
export const ROSTER_MIN = 3;
export const ROSTER_MAX = 50;
/** Entries kept in the editor. A paste or file bigger than this is cut and says so, so a huge input cannot freeze the page. */
export const ENTRY_CAP = 300;
/** Largest CSV file read, in characters. */
export const CSV_MAX_CHARS = 100_000;

export type LineStatus =
  | { kind: "ok"; address: Address; name?: string }
  | { kind: "pending"; name: string }
  | { kind: "unregistered"; name: string; reason: string }
  | { kind: "unavailable"; name: string; reason: string }
  | { kind: "invalid"; why: "format" | "checksum" | "zero" | "name" }
  | { kind: "excluded"; address: Address; role: "funder" | "builder" }
  | { kind: "duplicate"; address: Address; of: number };

export type Line = { /** 1-based position in the list. */ n: number; raw: string; status: LineStatus };

export type CohortEvaluation = {
  lines: Line[];
  /** The addresses the contract would receive, in the order entered. Empty unless every line is fine. */
  roster: Address[];
  /** Lines that are fine. */
  ok: number;
  /** Lines waiting for a QIE ID lookup. */
  pending: number;
  /** Lines that must be fixed or removed. */
  problems: number;
  /** Whether the number of fine lines is inside what the contract accepts. */
  size: "few" | "ok" | "many";
  /** True when nothing is wrong and nothing is waiting: the roster can be funded as listed. */
  complete: boolean;
};

const isQieShaped = (raw: string) => /\.qie$/i.test(raw);
const ZERO = /^0x0{40}$/i;

export function evaluateCohort(
  entries: readonly string[],
  opts: { funder?: string; builder?: string; resolutions?: ReadonlyMap<string, NameResolution> } = {},
): CohortEvaluation {
  const funder = opts.funder?.toLowerCase();
  const builder = opts.builder?.toLowerCase();
  const first = new Map<string, number>();
  const lines: Line[] = entries.map((raw, i) => {
    const n = i + 1;
    let address: string | undefined;
    let name: string | undefined;
    if (isQieShaped(raw)) {
      const normal = normaliseQieName(raw);
      if (!normal) return { n, raw, status: { kind: "invalid", why: "name" } };
      const res = opts.resolutions?.get(normal);
      if (!res) return { n, raw, status: { kind: "pending", name: normal } };
      if (res.status === "unregistered") return { n, raw, status: { kind: "unregistered", name: normal, reason: res.reason } };
      if (res.status === "unavailable") return { n, raw, status: { kind: "unavailable", name: normal, reason: res.reason } };
      address = res.address; name = normal;
    } else if (isAddress(raw, { strict: false })) {
      if (ZERO.test(raw)) return { n, raw, status: { kind: "invalid", why: "zero" } };
      if (!isAddress(raw)) return { n, raw, status: { kind: "invalid", why: "checksum" } };
      address = raw;
    } else {
      return { n, raw, status: { kind: "invalid", why: "format" } };
    }
    if (ZERO.test(address)) return { n, raw, status: { kind: "invalid", why: "zero" } };
    const checksummed = getAddress(address);
    const key = checksummed.toLowerCase();
    if (key === funder) return { n, raw, status: { kind: "excluded", address: checksummed, role: "funder" } };
    if (key === builder) return { n, raw, status: { kind: "excluded", address: checksummed, role: "builder" } };
    const earlier = first.get(key);
    if (earlier !== undefined) return { n, raw, status: { kind: "duplicate", address: checksummed, of: earlier } };
    first.set(key, n);
    return { n, raw, status: { kind: "ok", address: checksummed, name } };
  });

  const ok = lines.filter((l) => l.status.kind === "ok").length;
  const pending = lines.filter((l) => l.status.kind === "pending").length;
  const problems = lines.length - ok - pending;
  const size = ok < ROSTER_MIN ? "few" : ok > ROSTER_MAX ? "many" : "ok";
  const complete = problems === 0 && pending === 0 && size === "ok";
  return {
    lines,
    roster: complete ? lines.map((l) => (l.status as { address: Address }).address) : [],
    ok, pending, problems, size, complete,
  };
}

/** Plain-language reason for a line that cannot be used (empty for a fine or pending line). */
export function lineProblem(s: LineStatus): string {
  switch (s.kind) {
    case "invalid":
      return s.why === "zero" ? "is the zero address, which can never be a merchant"
        : s.why === "checksum" ? "has capital letters that do not match its checksum, so it may have a typo"
        : s.why === "name" ? "is not a valid QIE ID (lower-case letters, digits and hyphens, ending in .qie)"
        : "is not a wallet address (0x followed by 40 hexadecimal characters) or a QIE ID";
    case "excluded": return s.role === "funder" ? "is the funder's own wallet, which cannot be in the cohort" : "is the builder's wallet, which cannot be in the cohort";
    case "duplicate": return `is the same wallet as line ${s.of}`;
    case "unregistered": return "has no wallet address on record. Enter the wallet address instead";
    case "unavailable": return "could not be looked up right now. Try again, or enter the wallet address";
    default: return "";
  }
}

/** Splits typed or pasted text into entries: one per address or name, separated by lines, spaces, commas or semicolons. */
export function splitEntries(text: string): { entries: string[]; truncated: boolean } {
  const all = text.replace(/^﻿/, "").split(/[\s,;]+/).map((t) => t.replace(/^["'`<(\[]+|["'`>)\]]+$/g, "")).filter(Boolean);
  return { entries: all.slice(0, ENTRY_CAP), truncated: all.length > ENTRY_CAP };
}

/** One CSV row's cells, honouring double quotes ("a,b" stays one cell; "" is a quote). Separators: comma, semicolon or tab. */
function csvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === ";" || c === "\t") { cells.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

export type CsvImport = { entries: string[]; truncated: boolean; header: boolean; column?: string; problem?: string };

/**
 * Reads wallets out of CSV text. One column is used: the one headed address, wallet, merchant or QIE ID if there is a header row,
 * otherwise the first column of the first row that holds an address or a .qie name. Nothing in the file is interpreted: every cell is
 * kept as text, shown as typed and checked like any other entry, so a cell starting with = or @ is simply an invalid wallet.
 */
export function parseCsv(text: string): CsvImport {
  if (text.length > CSV_MAX_CHARS) return { entries: [], truncated: false, header: false, problem: "That file is larger than 100 KB, which is far more than a cohort needs. Use a file with just the wallet column." };
  const rows = text.replace(/^﻿/, "").split(/\r\n|\n|\r/).filter((l) => l.trim() !== "").map(csvRow);
  if (rows.length === 0) return { entries: [], truncated: false, header: false, problem: "The file is empty." };
  const headerWords = /^(address|wallet|wallets|merchant|merchants|merchant wallet|wallet address|qie ?id)$/i;
  const looksLikeWallet = (c: string) => isAddress(c, { strict: false }) || isQieShaped(c);
  const headIndex = rows[0].findIndex((c) => headerWords.test(c));
  const header = headIndex >= 0 && !rows[0].some(looksLikeWallet);
  let col = header ? headIndex : rows[0].findIndex(looksLikeWallet);
  if (col < 0) col = 0;
  const cells = rows.slice(header ? 1 : 0).map((r) => r[col] ?? "").filter((c) => c !== "");
  return { entries: cells.slice(0, ENTRY_CAP), truncated: cells.length > ENTRY_CAP, header, column: header ? rows[0][headIndex] : undefined };
}
