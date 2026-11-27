/**
 * QIE ID names, for readability only.
 *
 * QIE runs a public, read-only "wallet" MCP server (https://mcp.qie.digital/mcp) that holds no keys and cannot sign
 * or send anything. Its `qie_reverse_lookup` tool returns the QIE ID (`name.qie`) of an address, and only when that
 * name resolves back to the same address through QIE's published record stores. Footfall uses it to put a name next
 * to an address where a person is reading (an opened evidence panel, the connected wallet). It never changes what the
 * contract does and nothing depends on it: no name, no change.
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

/** Reads the tool's answer out of either a plain JSON-RPC body or a server-sent-event body, and accepts only a safe, verified name. */
export function parseReverseLookup(body: string): string | null {
  try {
    const dataLine = body.split("\n").map((l) => l.trim()).find((l) => l.startsWith("data:"));
    const rpc = JSON.parse(dataLine ? dataLine.slice(5).trim() : body) as { result?: { isError?: boolean; content?: { type?: string; text?: string }[] } };
    const res = rpc.result;
    if (!res || res.isError) return null;
    const text = res.content?.find((c) => c.type === "text")?.text;
    if (!text) return null;
    const out = JSON.parse(text) as { status?: string; name?: unknown };
    if (out.status !== "ok" || typeof out.name !== "string") return null;
    const name = out.name.toLowerCase();
    return NAME.test(name) ? name : null;
  } catch {
    return null;
  }
}

const cache = new Map<string, Promise<string | null>>();
let running = 0;
const queue: (() => void)[] = [];
async function gated<T>(job: () => Promise<T>): Promise<T> {
  while (running >= QIE_ID_LIMITS.parallel) await new Promise<void>((r) => queue.push(r));
  running++;
  try { return await job(); } finally { running--; queue.shift()?.(); }
}

/** The QIE ID of an address, or null (no name, lookups off, service unreachable, or an answer that fails validation). Never throws. */
export function lookupQieId(address: string): Promise<string | null> {
  const url = QIE_ID_URL;
  if (!url || !/^0x[0-9a-fA-F]{40}$/.test(address)) return Promise.resolve(null);
  const key = address.toLowerCase();
  let hit = cache.get(key);
  if (!hit) {
    hit = gated(async () => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "qie_reverse_lookup", arguments: { address, network: "mainnet" } } }),
        signal: AbortSignal.timeout(QIE_ID_LIMITS.timeoutMs),
      });
      if (!res.ok) throw new Error(`QIE ID service answered ${res.status}`);
      return parseReverseLookup(await res.text());
    }).catch(() => {
      setTimeout(() => cache.delete(key), QIE_ID_LIMITS.retryAfterFailureMs); // a failure is not remembered for long
      return null;
    });
    cache.set(key, hit);
  }
  return hit;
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
