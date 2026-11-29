import { expect } from "chai";
import http from "node:http";
import { FUNDING_LIMITS, classifyAnswer, loadFundingRelations, parseTransfers, type FundingInput } from "../web/lib/funding";

// The funding loader asks the explorer's token-transfer index (module=account&action=tokentx) about a programme's payers, one step back, and
// reports only what the transfers directly show. A stand-in explorer answers in the shape the real one does (checked against
// mainnet.qie.digital on 28 Nov 2026), so these tests need no network.

const a = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const TOKEN = a(0x70), FUNDER = a(0xf0), BUILDER = a(0xb0), M = [a(0x11), a(0x12), a(0x13)], P = [a(0xc1), a(0xc2), a(0xc3), a(0xc4)];
const SRC = a(0x5a), FAUCET = a(0xfa);

type Row = { from: string; to: string; value: string; timeStamp: string; hash: string; contractAddress?: string };
const row = (from: string, to: string, at: number, n: number, value = "1000000"): Row => ({ from, to, value, timeStamp: String(at), hash: h(n), contractAddress: TOKEN });

async function explorer(handler: (payer: string) => { status?: number; body: unknown }) {
  const requests: URLSearchParams[] = [];
  const server = http.createServer((req, res) => {
    const q = new URL(req.url ?? "", "http://x").searchParams;
    requests.push(q);
    const r = handler((q.get("address") ?? "").toLowerCase());
    res.statusCode = r.status ?? 200;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(r.body));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/api`, requests, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const input = (apiUrl: string | undefined, payers = P.map((p) => ({ payer: p, firstPaymentAt: 1000 }))): FundingInput => ({ apiUrl, token: TOKEN, payers, funder: FUNDER, builder: BUILDER, merchants: M });

describe("web/lib/funding: what the explorer's transfers show, and no more", () => {
  it("asks for QUSDC transfers to each payer, oldest first, within the limit, and nothing else", async () => {
    const ex = await explorer(() => ({ body: { status: "0", message: "No token transfers found", result: [] } }));
    try {
      const r = await loadFundingRelations(input(ex.url, [{ payer: P[0], firstPaymentAt: 1000 }]));
      expect(r.status).to.equal("ready");
      expect(ex.requests).to.have.length(1);
      const q = ex.requests[0];
      expect([q.get("module"), q.get("action"), q.get("address"), q.get("contractaddress"), q.get("sort"), q.get("offset"), q.get("page")]).to.deep.equal(["account", "tokentx", P[0], TOKEN, "asc", String(FUNDING_LIMITS.perPayerLimit), "1"]);
    } finally { await ex.close(); }
  });

  it("reports a participant who funded a payer before its first payment, with the transaction", async () => {
    const ex = await explorer((p) => ({ body: { status: "1", result: p === P[0] ? [row(FUNDER, P[0], 500, 1), row(M[0], P[0], 600, 2)] : [] } }));
    try {
      const r = await loadFundingRelations(input(ex.url));
      const rel = r.relations.filter((x) => x.kind === "participant-funded-payer");
      expect(rel.map((x) => (x as { role: string }).role).sort()).to.deep.equal(["enrolled merchant", "funder"]);
      expect(rel.find((x) => (x as { role: string }).role === "funder")).to.deep.include({ payer: P[0], source: FUNDER });
      expect((rel[0] as { transfers: { hash: string }[] }).transfers[0].hash).to.match(/^0x[0-9a-f]{64}$/);
    } finally { await ex.close(); }
  });

  it("reports several payers that received QUSDC from the same address, and does not report a source that funded only one", async () => {
    const ex = await explorer((p) => ({ body: { status: "1", result: p === P[0] ? [row(SRC, P[0], 10, 1), row(a(0x99), P[0], 11, 9)] : p === P[1] ? [row(SRC, P[1], 20, 2)] : p === P[2] ? [row(SRC, P[2], 30, 3)] : [] } }));
    try {
      const r = await loadFundingRelations(input(ex.url));
      const shared = r.relations.filter((x) => x.kind === "shared-source");
      expect(shared).to.have.length(1);
      expect(shared[0]).to.deep.include({ source: SRC });
      expect((shared[0] as { payers: string[] }).payers.sort()).to.deep.equal([P[0], P[1], P[2]]);
    } finally { await ex.close(); }
  });

  it("ignores funding that came after the payer's first qualifying payment, and minting", async () => {
    const ex = await explorer((p) => ({ body: { status: "1", result: p === P[0] ? [row(FUNDER, P[0], 1001, 1), row("0x0000000000000000000000000000000000000000", P[0], 5, 2), row(TOKEN, P[0], 6, 3)] : [] } }));
    try {
      expect((await loadFundingRelations(input(ex.url))).relations).to.deep.equal([]);
    } finally { await ex.close(); }
  });

  it("includes a transfer made at the very moment of the first payment, and excludes one a second later", async () => {
    const ex = await explorer((p) => ({ body: { status: "1", result: p === P[0] ? [row(FUNDER, P[0], 1000, 1), row(BUILDER, P[0], 1001, 2)] : [] } }));
    try {
      const rel = (await loadFundingRelations(input(ex.url))).relations;
      expect(rel).to.have.length(1);
      expect(rel[0]).to.deep.include({ source: FUNDER });
    } finally { await ex.close(); }
  });

  it("drops anything that is not a QUSDC transfer to that payer, or is malformed, rather than guessing", () => {
    const good = row(SRC, P[0], 5, 1);
    const rows = [
      good,
      { ...good, to: P[1], hash: h(2) },                       // to someone else
      { ...good, contractAddress: a(0x71), hash: h(3) },       // a different token
      { ...good, from: "nope", hash: h(4) },
      { ...good, hash: "0x12" },
      { ...good, value: "1e6", hash: h(5) },
      { ...good, timeStamp: "soon", hash: h(6) },
    ];
    expect(parseTransfers({ result: rows }, P[0], TOKEN)).to.have.length(1);
    expect(parseTransfers({ result: "none" }, P[0], TOKEN)).to.deep.equal([]);
    expect(parseTransfers(null, P[0], TOKEN)).to.deep.equal([]);
  });

  it("an explorer that is down: unavailable, said plainly, no relationship invented", async () => {
    const ex = await explorer(() => ({ status: 503, body: {} }));
    try {
      const r = await loadFundingRelations(input(ex.url));
      expect(r.status).to.equal("unavailable");
      expect(r.relations).to.deep.equal([]);
      expect(r.notes.join(" ")).to.match(/did not answer/);
      expect(r.notes.join(" ")).to.match(/says nothing about the payers/);
    } finally { await ex.close(); }
  });

  it("an explorer that fails for some payers: partial, and says how many", async () => {
    const ex = await explorer((p) => (p === P[1] ? { status: 500, body: {} } : { body: { result: p === P[0] ? [row(FUNDER, P[0], 5, 1)] : [] } }));
    try {
      const r = await loadFundingRelations(input(ex.url));
      expect(r.status).to.equal("partial");
      expect(r.notes.join(" ")).to.match(/did not answer for 1 of 4 payers/);
      expect(r.relations).to.have.length(1);
    } finally { await ex.close(); }
  });

  it("marks a payer truncated when the oldest transfers returned all precede its first payment and the limit was reached", async () => {
    const many = Array.from({ length: FUNDING_LIMITS.perPayerLimit }, (_, i) => row(a(0x500 + i), P[0], 10 + i, 100 + i));
    const ex = await explorer((p) => ({ body: { result: p === P[0] ? many : [] } }));
    try {
      const r = await loadFundingRelations(input(ex.url, [{ payer: P[0], firstPaymentAt: 1_000_000 }]));
      expect(r.status).to.equal("partial");
      expect(r.notes.join(" ")).to.match(/more transfers before the first payment than the 50 that were read/);
    } finally { await ex.close(); }
  });

  it("is not truncated when the oldest transfers read already reach past the first payment", async () => {
    const many = Array.from({ length: FUNDING_LIMITS.perPayerLimit }, (_, i) => row(a(0x500 + i), P[0], 10 + i * 100, 100 + i));
    const ex = await explorer(() => ({ body: { result: many } }));
    try {
      const r = await loadFundingRelations(input(ex.url, [{ payer: P[0], firstPaymentAt: 1000 }]));
      expect(r.status).to.equal("ready");
    } finally { await ex.close(); }
  });

  it("is bounded: at most 20 payers are asked about, three at a time, and the rest are mentioned", async () => {
    let live = 0, maxLive = 0;
    const server = http.createServer(async (_req, res) => {
      live++; maxLive = Math.max(maxLive, live);
      await new Promise((r) => setTimeout(r, 25));
      res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ result: [] })); live--;
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const payers = Array.from({ length: 35 }, (_, i) => ({ payer: a(0xc00 + i), firstPaymentAt: 1000 }));
      const r = await loadFundingRelations(input(`http://127.0.0.1:${(server.address() as { port: number }).port}/api`, payers));
      expect(r.asked).to.equal(20);
      expect(r.of).to.equal(35);
      expect(maxLive).to.be.at.most(FUNDING_LIMITS.concurrency);
      expect(r.notes.join(" ")).to.match(/Only the 20 payers .* of 35/);
    } finally { await new Promise<void>((r) => server.close(() => r())); }
  });

  it("with no explorer index configured, makes no request and says so", async () => {
    const r = await loadFundingRelations(input(undefined));
    expect(r.status).to.equal("off");
    expect(r.asked).to.equal(0);
    expect(r.notes.join(" ")).to.match(/No explorer index is configured/);
  });

  it("always states that a transfer is not proof of common ownership", async () => {
    const ex = await explorer(() => ({ body: { result: [] } }));
    try {
      const r = await loadFundingRelations(input(ex.url));
      expect(r.notes.join(" ")).to.match(/does not show that the same person controls both/);
      expect(r.notes.join(" ")).to.match(/faucet, an exchange or a shared friend/);
      void FAUCET;
    } finally { await ex.close(); }
  });
});

describe("web/lib/funding: coverage, and the difference between 'nothing found' and 'could not look'", () => {
  const ok = (rows: Row[]) => ({ status: rows.length ? "1" : "0", message: rows.length ? "OK" : "No token transfers found", result: rows });
  const three = [{ payer: P[0], firstPaymentAt: 1000 }, { payer: P[1], firstPaymentAt: 1000 }, { payer: P[2], firstPaymentAt: 1000 }];

  it("inspected with matches, inspected and empty, and not inspected are counted separately and add up", async () => {
    const ex = await explorer((p) => ({ body: ok(p === P[0] ? [row(FUNDER, P[0], 5, 1)] : []) }));
    try {
      const r = await loadFundingRelations(input(ex.url, three));
      expect(r.status).to.equal("ready");
      expect(r.coverage).to.deep.include({ payers: 3, asked: 3, inspected: 3, withMatches: 1, empty: 2, truncated: 0, notInspected: 0 });
      expect(r.perPayer.map((x) => x.lookup)).to.deep.equal(["matches", "empty", "empty"]);
      expect(r.notes.join(" ")).to.match(/Not finding a relationship is not evidence that none exists/);
    } finally { await ex.close(); }
  });

  it("an empty answer for every payer is 'inspected, nothing found', never 'unavailable'", async () => {
    const ex = await explorer(() => ({ body: ok([]) }));
    try {
      const r = await loadFundingRelations(input(ex.url, three));
      expect(r.status).to.equal("ready");
      expect(r.relations).to.deep.equal([]);
      expect(r.coverage.empty).to.equal(3);
    } finally { await ex.close(); }
  });

  it("HTTP 200 carrying an error is an error: a string result, a NOTOK message, or a rate-limit message", () => {
    const k = (b: unknown) => { const r = classifyAnswer(b, P[0], TOKEN, 1000); return r.kind === "failed" ? r.why : "ok"; };
    expect(k({ status: "0", message: "NOTOK", result: "Invalid API key" })).to.equal("api-error");
    expect(k({ status: "0", message: "NOTOK", result: "Max rate limit reached" })).to.equal("rate-limited");
    expect(k({ status: "0", message: "Query Timeout occured. Please select a smaller result dataset", result: [] })).to.equal("api-error");
    expect(k({ status: "0", message: "Too many requests", result: [] })).to.equal("rate-limited");
    expect(k({ status: "0", message: "No token transfers found", result: [] })).to.equal("ok");
    expect(k({ status: "1", message: "OK", result: [] })).to.equal("ok");
  });

  it("malformed bodies are 'unreadable', not 'empty': not an object, wrong shape, or no record that can be read", () => {
    const k = (b: unknown) => { const r = classifyAnswer(b, P[0], TOKEN, 1000); return r.kind === "failed" ? r.why : "ok"; };
    expect(k(null)).to.equal("malformed");
    expect(k([])).to.equal("malformed");
    expect(k("<html>")).to.equal("malformed");
    expect(k({ message: "OK" })).to.equal("malformed");
    expect(k({ status: "1", message: "OK", result: [{ nonsense: true }, 7] })).to.equal("malformed");
    // some readable and some not: usable, and the dropped records are counted
    const mixed = classifyAnswer({ status: "1", message: "OK", result: [row(FUNDER, P[0], 5, 1), { nonsense: true }] }, P[0], TOKEN, 1000);
    expect(mixed.kind === "ok" && mixed.dropped).to.equal(1);
  });

  it("end to end: HTTP failure, rate limit, 200-with-error and malformed JSON are each counted under their own heading", async () => {
    const by: Record<string, () => { status?: number; body: unknown }> = {
      [P[0]]: () => ({ status: 503, body: {} }),
      [P[1]]: () => ({ status: 429, body: {} }),
      [P[2]]: () => ({ body: { status: "0", message: "NOTOK", result: "Invalid API key" } }),
      [P[3]]: () => ({ body: "just a string" }),
    };
    const ex = await explorer((p) => by[p]());
    try {
      const r = await loadFundingRelations(input(ex.url));
      expect(r.status).to.equal("unavailable");
      expect(r.coverage.failed).to.deep.equal({ unavailable: 1, rateLimited: 1, apiError: 1, malformed: 1 });
      expect(r.coverage.inspected).to.equal(0);
      expect(r.relations).to.deep.equal([]);
      expect(r.notes.join(" ")).to.match(/says nothing about the payers/);
    } finally { await ex.close(); }
  });

  it("an unreadable JSON body from a server is 'malformed'", async () => {
    const server = http.createServer((_q, res) => { res.setHeader("content-type", "application/json"); res.end("{not json"); });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const r = await loadFundingRelations(input(`http://127.0.0.1:${(server.address() as { port: number }).port}/api`, three));
      expect(r.coverage.failed.malformed).to.equal(3);
    } finally { await new Promise<void>((r) => server.close(() => r())); }
  });

  it("partial success: some payers inspected, some not; the status is partial and 'no relationship' is not presented as a finding", async () => {
    const ex = await explorer((p) => (p === P[2] ? { body: { status: "0", message: "NOTOK", result: "Max rate limit reached" } } : { body: ok(p === P[0] ? [row(FUNDER, P[0], 5, 1)] : []) }));
    try {
      const r = await loadFundingRelations(input(ex.url, three));
      expect(r.status).to.equal("partial");
      expect(r.coverage).to.deep.include({ asked: 3, inspected: 2, withMatches: 1, empty: 1 });
      expect(r.coverage.failed.rateLimited).to.equal(1);
      expect(r.notes.join(" ")).to.match(/did not answer for 1 of 3 payers \(1 were refused for rate limiting\)/);
      expect(r.perPayer.map((x) => x.lookup)).to.deep.equal(["matches", "empty", "rate-limited"]);
    } finally { await ex.close(); }
  });

  it("truncation is reported per payer, and the payers beyond the bound are listed as not inspected with exact counts", async () => {
    const many = Array.from({ length: FUNDING_LIMITS.perPayerLimit }, (_, i) => row(a(0x500 + i), P[0], 10 + i, 100 + i));
    const ex = await explorer((p) => ({ body: ok(p === P[0] ? many : []) }));
    try {
      const payers = Array.from({ length: 23 }, (_, i) => ({ payer: i === 0 ? P[0] : a(0xc00 + i), firstPaymentAt: 1_000_000 }));
      const r = await loadFundingRelations(input(ex.url, payers));
      expect(r.status).to.equal("partial");
      expect(r.coverage).to.deep.include({ payers: 23, asked: 20, inspected: 20, truncated: 1, empty: 19, notInspected: 3 });
      expect(r.perPayer.filter((x) => x.lookup === "not-inspected")).to.have.length(3);
      expect(r.perPayer).to.have.length(23);
      expect(r.notes.join(" ")).to.match(/other 3 were not inspected, so nothing is said about them/);
    } finally { await ex.close(); }
  });

  it("a transfer in the same second as the first qualifying payment is not described as 'before' it", async () => {
    const ex = await explorer((p) => ({ body: ok(p === P[0] ? [row(FUNDER, P[0], 1000, 1)] : []) }));
    try {
      const r = await loadFundingRelations(input(ex.url, [{ payer: P[0], firstPaymentAt: 1000 }]));
      const rel = r.relations[0] as Extract<(typeof r.relations)[number], { kind: "participant-funded-payer" }>;
      expect(rel.transfers[0].sameTime).to.equal(true);
      const earlier = await loadFundingRelations(input(ex.url, [{ payer: P[0], firstPaymentAt: 2000 }]));
      expect((earlier.relations[0] as any).transfers[0].sameTime).to.equal(undefined);
    } finally { await ex.close(); }
  });

  it("with no explorer configured there is no coverage to report: every payer is 'not inspected'", async () => {
    const r = await loadFundingRelations(input(undefined, three));
    expect(r.status).to.equal("off");
    expect(r.coverage).to.deep.include({ asked: 0, inspected: 0, notInspected: 3 });
  });
});
