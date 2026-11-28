/**
 * QIE ID names, for readability only.
 *
 * QIE runs a public, read-only "wallet" MCP server (https://mcp.qie.digital/mcp) that holds no keys and cannot sign
 * or send anything. Two of its tools matter here, both read-only (verified live on 28 Nov 2026):
 *   - `qie_reverse_lookup` returns the QIE ID (`name.qie`) of an address, and only when that name resolves back to the same
 *     address through QIE's published record stores. Footfall puts the name next to an address where a person is reading
 *     (an opened evidence panel, the connected wallet).
 *   - `qie_resolve_name` returns the address a QIE ID points to (or no address when the name has no record). Footfall uses it
 *     when a funder types a name instead of an address, then asks the reverse question about the answer and shows whether the
 *     two directions agree. A name that does not resolve is never guessed.
 * Neither changes what the contract does. The contract only ever receives addresses, so nothing depends on a name.
 *
 * Privacy: a lookup sends one public wallet address, and the visitor's IP address as with any request, to that
 * server. So lookups are lazy (never for a whole roster at once), cached for the session, limited to three at a time,
 * and can be switched off with NEXT_PUBLIC_QIE_ID_URL="" at build time. Only plain ASCII names are ever displayed,
 * so a lookalike-character name cannot imitate another one; an address is always shown beside its name.
 */
import { useEffect, useState } from "react";
import { IS_MAINNET } from "./config";

const configured = process.env.NEXT_PUBLIC_QIE_ID_URL;
/** The MCP endpoint, or undefined when lookups are off (set to an empty string to turn them off; there is no default off mainnet). */
export const QIE_ID_URL: string | undefined = configured !== undefined ? configured.trim() || undefined : IS_MAINNET ? "https://mcp.qie.digital/mcp" : undefined;

export const QIE_ID_LIMITS = { parallel: 3, timeoutMs: 8_000, retryAfterFailureMs: 60_000 } as const;

// ASCII labels of letters, digits and hyphens, ending in .qie, bounded in length.
const NAME = /^(?=.{5,96}$)[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?)*\.qie$/;

/** The JSON a tool returned, from either a plain JSON-RPC body or a server-sent-event body; null for anything malformed or flagged as an error. */
function toolJson(body: string): Record<string, unknown> | null {
  try {
    const dataLine = body.split("\n").map((l) => l.trim()).find((l) => l.startsWith("data:"));
    const rpc = JSON.parse(dataLine ? dataLine.slice(5).trim() : body) as { result?: { isError?: boolean; content?: { type?: string; text?: string }[] } };
    const res = rpc.result;
    if (!res || res.isError) return null;
    const text = res.content?.find((c) => c.type === "text")?.text;
    if (!text) return null;
    const out = JSON.parse(text) as unknown;
    return out && typeof out === "object" && !Array.isArray(out) ? (out as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reads the reverse-lookup answer and accepts only a safe, verified name. */
export function parseReverseLookup(body: string): string | null {
  const out = toolJson(body);
  if (!out || out.status !== "ok" || typeof out.name !== "string") return null;
  const name = out.name.toLowerCase();
  return NAME.test(name) ? name : null;
}

/** A QIE ID as typed, normalised (trimmed, lower case), or null if it is not a plain ASCII `.qie` name. A bare label is not completed for the person. */
export function normaliseQieName(input: string): string | null {
  const n = input.trim().toLowerCase();
  return NAME.test(n) ? n : null;
}

const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ADDRESS = /^0x0{40}$/;

/**
 * Reads the forward answer. `{ address }` is a usable address (never the zero address); `{ address: null }` is "no record for this name"
 * (the server says so explicitly); null is anything else: a malformed body, an error, an answer about a different name, or an address
 * that is not 20 bytes of hex. Callers must treat null as "could not check", not as "no such name".
 */
export function parseResolveName(body: string, expected: string): { address: string | null; reason?: string } | null {
  const out = toolJson(body);
  if (!out || out.status !== "ok") return null;
  if (typeof out.name === "string" && out.name.toLowerCase() !== expected) return null;
  if (out.address === null) return { address: null, reason: typeof out.reason === "string" ? out.reason.slice(0, 280) : undefined };
  if (typeof out.address !== "string" || !HEX_ADDRESS.test(out.address) || ZERO_ADDRESS.test(out.address)) return null;
  return { address: out.address };
}

const cache = new Map<string, Promise<string | null>>();
const failedKeys = new Set<string>();
/** Whether the last reverse lookup of this address failed (service off or unreachable) rather than answering "no name". */
export const lookupFailed = (address: string) => failedKeys.has(address.toLowerCase());
let running = 0;
const queue: (() => void)[] = [];
async function gated<T>(job: () => Promise<T>): Promise<T> {
  while (running >= QIE_ID_LIMITS.parallel) await new Promise<void>((r) => queue.push(r));
  running++;
  try { return await job(); } finally { running--; queue.shift()?.(); }
}

async function callTool(url: string, tool: string, args: Record<string, unknown>): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
    signal: AbortSignal.timeout(QIE_ID_LIMITS.timeoutMs),
  });
  if (!res.ok) throw new Error(`QIE ID service answered ${res.status}`);
  return res.text();
}

/** The QIE ID of an address, or null (no name, lookups off, service unreachable, or an answer that fails validation). Never throws. */
export function lookupQieId(address: string): Promise<string | null> {
  const url = QIE_ID_URL;
  if (!url || !HEX_ADDRESS.test(address)) return Promise.resolve(null);
  const key = address.toLowerCase();
  let hit = cache.get(key);
  if (!hit) {
    hit = gated(async () => parseReverseLookup(await callTool(url, "qie_reverse_lookup", { address, network: "mainnet" }))).catch(() => {
      failedKeys.add(key);
      setTimeout(() => { cache.delete(key); failedKeys.delete(key); }, QIE_ID_LIMITS.retryAfterFailureMs); // a failure is not remembered for long
      return null;
    });
    cache.set(key, hit);
  }
  return hit;
}

/** Whether the address a name points to points back to the same name. */
export type ReverseCheck =
  | { kind: "same" }
  | { kind: "different"; name: string }
  | { kind: "none" }
  | { kind: "unknown" };

/**
 * What the two directions say about a name a person typed. `checkedAt` (ms since the epoch) and `ms` (how long the lookups took)
 * are shown beside the result so a stale or slow check is visible as such.
 */
export type NameResolution =
  | { status: "resolved"; name: string; address: string; reverse: ReverseCheck; checkedAt: number; ms: number }
  | { status: "unregistered"; name: string; reason: string; checkedAt: number; ms: number }
  | { status: "unavailable"; name: string; reason: string; checkedAt: number; ms: number };

const resolutions = new Map<string, Promise<NameResolution>>();

/**
 * Resolves a QIE ID to an address and checks the answer the other way round. Never throws and never guesses: when the service is off or
 * unreachable the result says `unavailable`, which a caller must not read as "the name does not exist". A name that resolves but whose
 * address has a different default name (or none) is returned as resolved with that fact in `reverse`: it is the person's call whether
 * that matters, so it is shown, not hidden or blocked.
 */
export function resolveQieName(input: string): Promise<NameResolution> {
  const name = normaliseQieName(input);
  const started = Date.now();
  if (!name) return Promise.resolve({ status: "unavailable", name: input.trim().slice(0, 96), reason: "That is not a QIE ID. A QIE ID is lower-case letters, digits and hyphens ending in .qie.", checkedAt: started, ms: 0 });
  const url = QIE_ID_URL;
  if (!url) return Promise.resolve({ status: "unavailable", name, reason: "QIE ID lookups are switched off in this deployment. Enter the wallet address instead.", checkedAt: started, ms: 0 });
  let hit = resolutions.get(name);
  if (!hit) {
    hit = (async (): Promise<NameResolution> => {
      try {
        const forward = parseResolveName(await gated(() => callTool(url, "qie_resolve_name", { name, network: "mainnet" })), name);
        if (!forward) throw new Error("unreadable answer");
        if (forward.address === null) return { status: "unregistered", name, reason: forward.reason ?? "No record maps this name to an address.", checkedAt: Date.now(), ms: Date.now() - started };
        const back = await lookupQieId(forward.address);
        const reverse: ReverseCheck = back === name ? { kind: "same" } : back ? { kind: "different", name: back } : { kind: "none" };
        return { status: "resolved", name, address: forward.address, reverse, checkedAt: Date.now(), ms: Date.now() - started };
      } catch {
        setTimeout(() => resolutions.delete(name), QIE_ID_LIMITS.retryAfterFailureMs);
        return { status: "unavailable", name, reason: "The QIE ID service did not answer. This says nothing about the name. Try again, or enter the wallet address.", checkedAt: Date.now(), ms: Date.now() - started };
      }
    })();
    resolutions.set(name, hit);
  }
  return hit;
}

/** Resolutions for the names given, as they arrive. Lookups run at most three at a time and each name is asked once. */
export function useNameResolutions(names: readonly string[]): Map<string, NameResolution> {
  const [found, setFound] = useState<Map<string, NameResolution>>(() => new Map());
  const key = names.join("\n");
  useEffect(() => {
    let live = true;
    for (const n of key ? key.split("\n") : []) {
      void resolveQieName(n).then((r) => { if (live) setFound((m) => (m.get(n) === r ? m : new Map(m).set(n, r))); });
    }
    return () => { live = false; };
  }, [key]);
  return found;
}

/** The QIE ID for an address once it is known, otherwise undefined. `enabled` keeps lookups lazy (for example: only while a row is open). */
export function useQieId(address: string | undefined, enabled = true): string | undefined {
  const [name, setName] = useState<string | undefined>();
  useEffect(() => {
    setName(undefined);
    if (!enabled || !address || !QIE_ID_URL) return;
    let live = true;
    void lookupQieId(address).then((n) => { if (live && n) setName(n); });
    return () => { live = false; };
  }, [address, enabled]);
  return name;
}
