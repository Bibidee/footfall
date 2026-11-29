import { custom, http, toHex, type Chain, type Hex, type Transport } from "viem";

/**
 * Reading the chain through more than one QIE node without believing any of them blindly.
 *
 *   guard()     wraps one node: it must report the chain this build is for before it is ever used (a wrong chain is remembered for ever),
 *               and a node that is far behind the newest block any node has reported is not allowed to answer.
 *   failover()  asks the nodes in turn, with bounded attempts. A node that did not answer is skipped; a node that DID answer (a revert,
 *               a bad request) is believed, because the same question gets the same answer everywhere. It never returns an empty
 *               result for a question that failed: a failure is an error.
 *   crossCheck() for figures that matter (the escrow's solvency): asks two or three nodes the same question at the SAME block, and
 *               compares the block hash and the figures. Agreement, one source only, disagreement and nothing-answered are four
 *               different results; contradicting figures are never averaged, picked between or shown as true.
 *
 * Everything here works on plain request functions, so it can be driven by scripted nodes in tests; resilientTransport() is the one
 * place that turns real endpoints into a viem transport.
 */
export type RequestFn = (args: { method: string; params?: readonly unknown[] | object }) => Promise<unknown>;
export type Endpoint = { url: string; request: RequestFn };

export const RPC_LIMITS = {
  /** One HTTP request to one node. */
  timeoutMs: 8_000,
  /** A fallback node may be at most this many blocks behind the newest block any node has reported. */
  maxBehindBlocks: 25,
  /** How long a fallback node's height check stays valid. */
  recheckHeadMs: 30_000,
  retryDelayMs: 150,
  /** A cross-check reads at the lowest head minus this, a block every live node already has. */
  snapshotLagBlocks: 2,
  /** At most this many nodes take part in a cross-check. */
  maxSources: 3,
} as const;

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return u; } };
const num = (x: unknown): bigint | undefined => { try { return typeof x === "string" || typeof x === "number" || typeof x === "bigint" ? BigInt(x) : undefined; } catch { return undefined; } };
const describe = (e: unknown) => String((e as Error)?.message ?? e).split("\n")[0].slice(0, 140);

/** The newest block number any node has reported, shared by every guard of one build. */
export class HeadTracker {
  highest = 0n;
  seen(n: bigint) { if (n > this.highest) this.highest = n; }
}

/** A node that may not be used: on another chain (permanent) or far behind the others (re-checked later). */
export class EndpointRejected extends Error {
  constructor(readonly url: string, readonly reason: string, readonly permanent: boolean) {
    super(`${hostOf(url)} ${reason}`);
    this.name = "EndpointRejected";
  }
}

/** Every node was tried and none could answer. This is a connection problem: it says nothing about the chain. */
export class RpcUnavailable extends Error {
  constructor(readonly problems: string[]) {
    super(`No QIE RPC endpoint answered (${problems.join("; ")}). This is a connection problem, not information about the chain.`);
    this.name = "RpcUnavailable";
  }
}

export function guard(request: RequestFn, o: { url: string; chainId: number; tracker: HeadTracker; primary?: boolean; now?: () => number }): RequestFn {
  const now = o.now ?? Date.now;
  let chain: Promise<void> | undefined;
  let headCheckedAt = -Infinity;
  const verifyChain = () => (chain ??= (async () => {
    const id = num(await request({ method: "eth_chainId" }));
    if (id === undefined || Number(id) !== o.chainId) throw new EndpointRejected(o.url, `reports chain ${id === undefined ? "unknown" : id.toString()}, not ${o.chainId}`, true);
  })().catch((e) => { if (!(e instanceof EndpointRejected && e.permanent)) chain = undefined; throw e; })); // a wrong chain is remembered; a network failure is retried
  const verifyHead = async () => {
    if (o.primary || now() - headCheckedAt < RPC_LIMITS.recheckHeadMs) return;
    const head = num(await request({ method: "eth_blockNumber" }));
    if (head === undefined) throw new EndpointRejected(o.url, "did not report a block number", false);
    o.tracker.seen(head);
    if (o.tracker.highest > 0n && head + BigInt(RPC_LIMITS.maxBehindBlocks) < o.tracker.highest) throw new EndpointRejected(o.url, `is ${o.tracker.highest - head} blocks behind the newest block seen`, false);
    headCheckedAt = now();
  };
  return async (args) => {
    await verifyChain();
    await verifyHead();
    const r = await request(args);
    if (args.method === "eth_blockNumber") { const n = num(r); if (n !== undefined) o.tracker.seen(n); }
    return r;
  };
}

/**
 * The node answered, and the answer would be the same anywhere: a revert, a bad parameter, an unknown method. QIE's nodes report a revert as
 * code 3, "execution reverted"; a local test node words it "Transaction reverted" under an internal-error code, so the wording counts too.
 * An internal error that does not say it is a revert is the node's own trouble and goes to the next node.
 */
const deterministic = (e: unknown) => {
  if (e instanceof EndpointRejected) return false;
  const code = (e as { code?: number })?.code;
  return code === 3 || code === -32602 || code === -32601 || /revert/i.test(String((e as Error)?.message ?? ""));
};

export function failover(endpoints: Endpoint[], o: { sleep?: (ms: number) => Promise<void>; onUse?: (url: string) => void } = {}): RequestFn {
  if (endpoints.length === 0) throw new Error("no RPC endpoint is configured");
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const attempts = Math.max(2, endpoints.length); // every node once; a single node gets a second try
  let sticky = 0; // the node that answered last is asked first
  return async (args) => {
    const problems: string[] = [];
    for (let attempt = 0; attempt < attempts; attempt++) {
      const i = (sticky + attempt) % endpoints.length;
      try {
        const r = await endpoints[i].request(args);
        sticky = i;
        o.onUse?.(endpoints[i].url);
        return r;
      } catch (e) {
        if (deterministic(e)) throw e;
        problems.push(`${hostOf(endpoints[i].url)}: ${describe(e)}`);
        if (attempt + 1 < attempts) await sleep(RPC_LIMITS.retryDelayMs);
      }
    }
    throw new RpcUnavailable(problems);
  };
}

export type SourceReport = { url: string; ok: boolean; chainId?: number; head?: bigint; blockHash?: Hex; ms?: number; problem?: string };
export type Agreement = "agreed" | "single-source" | "disagree" | "unavailable";
export type CrossCheck<T> = { agreement: Agreement; block?: bigint; value?: T; sources: SourceReport[]; note: string };

const canon = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? `${x}n` : x));

/**
 * The same question to several nodes at one block. `read` is given a node's request function and the block and returns the figures.
 * Only nodes on the right chain take part; they are compared on the block's hash and on the figures.
 */
export async function crossCheck<T>(endpoints: Endpoint[], chainId: number, read: (request: RequestFn, block: bigint) => Promise<T>, o: { now?: () => number } = {}): Promise<CrossCheck<T>> {
  const now = o.now ?? Date.now;
  const probes = await Promise.all(endpoints.slice(0, RPC_LIMITS.maxSources).map(async (e): Promise<SourceReport> => {
    const t0 = now();
    try {
      const id = num(await e.request({ method: "eth_chainId" }));
      if (id === undefined || Number(id) !== chainId) return { url: e.url, ok: false, chainId: id === undefined ? undefined : Number(id), problem: `reports chain ${id === undefined ? "unknown" : id.toString()}, not ${chainId}` };
      const head = num(await e.request({ method: "eth_blockNumber" }));
      if (head === undefined) return { url: e.url, ok: false, chainId, problem: "did not report a block number" };
      return { url: e.url, ok: true, chainId, head, ms: now() - t0 };
    } catch (err) {
      return { url: e.url, ok: false, problem: describe(err) };
    }
  }));
  const live = probes.filter((p) => p.ok);
  if (live.length === 0) return { agreement: "unavailable", sources: probes, note: "No node answered, or none was on the right chain." };
  const block = live.map((p) => p.head as bigint).reduce((a, b) => (a < b ? a : b)) - BigInt(RPC_LIMITS.snapshotLagBlocks);
  const answers = await Promise.all(live.map(async (p) => {
    const e = endpoints.find((x) => x.url === p.url) as Endpoint;
    try {
      const b = (await e.request({ method: "eth_getBlockByNumber", params: [toHex(block), false] })) as { hash?: Hex } | null;
      if (!b?.hash) throw new Error("did not know the block");
      const value = await read(e.request, block);
      p.blockHash = b.hash;
      return { p, hash: b.hash, value };
    } catch (err) {
      p.ok = false;
      p.problem = describe(err);
      return undefined;
    }
  }));
  const good = answers.filter((a): a is NonNullable<typeof a> => a !== undefined);
  if (good.length === 0) return { agreement: "unavailable", block, sources: probes, note: "The nodes were reachable but none could answer at the snapshot block." };
  if (good.length === 1) return { agreement: "single-source", block, value: good[0].value, sources: probes, note: `Read from one node (${hostOf(good[0].p.url)}); no second node could confirm it.` };
  const same = good.every((a) => a.hash === good[0].hash && canon(a.value) === canon(good[0].value));
  return same
    ? { agreement: "agreed", block, value: good[0].value, sources: probes, note: `${good.length} nodes returned the same block hash and the same figures.` }
    : { agreement: "disagree", block, sources: probes, note: "The nodes returned a different block hash or different figures for the same block. Nothing is shown as true." };
}

/** Real endpoints as guarded request functions (and their raw, unguarded twins for cross-checks). */
export function endpointsFor(urls: readonly string[], chain: Chain, fetchFn?: typeof fetch): { guarded: Endpoint[]; raw: Endpoint[] } {
  const tracker = new HeadTracker();
  const raw = urls.map((url): Endpoint => ({ url, request: http(url, { batch: true, retryCount: 0, timeout: RPC_LIMITS.timeoutMs, fetchFn })({ chain, retryCount: 0 }).request as unknown as RequestFn }));
  const guarded = raw.map((e, i): Endpoint => ({ url: e.url, request: guard(e.request, { url: e.url, chainId: chain.id, tracker, primary: i === 0 }) }));
  return { guarded, raw };
}

/** The transport every read in the app uses: the configured node first, then the listed fallbacks, each guarded. */
export function resilientTransport(urls: readonly string[], chain: Chain): Transport {
  return custom({ request: failover(endpointsFor(urls, chain).guarded) as never }, { retryCount: 0 });
}
