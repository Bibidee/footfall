/**
 * QIE ID names (web/lib/qieid.ts), against a small stand-in for QIE's read-only MCP server that answers in the same
 * shape the live service does (a server-sent-event body wrapping a JSON-RPC result). The live service itself is
 * checked by the last test, which runs only with LIVE=1 so the suite does not depend on the network.
 */
import { expect } from "chai";
import http from "node:http";

type Mod = typeof import("../web/lib/qieid");

function load(env: Record<string, string | undefined>): Mod {
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  for (const f of ["config", "qieid"]) delete require.cache[require.resolve(`../web/lib/${f}`)];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../web/lib/qieid");
}

const sse = (payload: object) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
const answer = (obj: object, isError = false) => sse({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(obj) }], ...(isError ? { isError: true } : {}) } });
const ok = (address: string, name: string | null) => answer({ network: "mainnet", chainId: 1990, status: "ok", address, name, registry: name ? "wallet" : null });

type Reply = { status?: number; body: string; delayMs?: number };
async function startMcp(handler: (args: { address: string }, raw: any, headers: http.IncomingHttpHeaders) => Reply) {
  const requests: { raw: any; headers: http.IncomingHttpHeaders }[] = [];
  let live = 0, maxLive = 0;
  const server = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", async () => {
      live++; maxLive = Math.max(maxLive, live);
      const raw = JSON.parse(data || "{}");
      requests.push({ raw, headers: req.headers });
      const r = handler(raw.params?.arguments ?? {}, raw, req.headers);
      if (r.delayMs) await new Promise((x) => setTimeout(x, r.delayMs));
      res.statusCode = r.status ?? 200;
      res.setHeader("content-type", "text/event-stream");
      res.end(r.body);
      live--;
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/mcp`;
  return { url, requests, maxLive: () => maxLive, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const A = (n: number) => "0x" + n.toString(16).padStart(40, "0");

describe("QIE ID names", function () {
  this.timeout(60_000);

  it("asks QIE's lookup service for exactly one address and returns the verified name", async () => {
    const mcp = await startMcp((a) => ({ body: ok(a.address, "bob.qie") }));
    try {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
      expect(await q.lookupQieId(A(1))).to.equal("bob.qie");
      const sent = mcp.requests[0];
      expect(sent.raw.method).to.equal("tools/call");
      expect(sent.raw.params.name).to.equal("qie_reverse_lookup");
      expect(sent.raw.params.arguments).to.deep.equal({ address: A(1), network: "mainnet" });
      expect(String(sent.headers.accept)).to.include("text/event-stream");
      expect(mcp.requests).to.have.length(1);
    } finally { await mcp.close(); }
  });

  it("returns null for an address without a name", async () => {
    const mcp = await startMcp((a) => ({ body: ok(a.address, null) }));
    try {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
      expect(await q.lookupQieId(A(2))).to.equal(null);
    } finally { await mcp.close(); }
  });

  it("remembers answers for the session: the same address, in any letter case, is asked once", async () => {
    const mcp = await startMcp((a) => ({ body: ok(a.address, "shop.qie") }));
    try {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
      const mixed = "0x" + "AbCdEf".repeat(6) + "abcd";
      const [a, b, c] = await Promise.all([q.lookupQieId(mixed), q.lookupQieId(mixed.toLowerCase()), q.lookupQieId(mixed)]);
      expect([a, b, c]).to.deep.equal(["shop.qie", "shop.qie", "shop.qie"]);
      expect(mcp.requests).to.have.length(1);
    } finally { await mcp.close(); }
  });

  it("never has more than three lookups in flight, however many wallets are on screen", async () => {
    const mcp = await startMcp((a) => ({ body: ok(a.address, "x.qie"), delayMs: 120 }));
    try {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
      const names = await Promise.all(Array.from({ length: 9 }, (_, i) => q.lookupQieId(A(100 + i))));
      expect(names.every((n) => n === "x.qie")).to.equal(true);
      expect(mcp.requests).to.have.length(9);
      expect(mcp.maxLive()).to.be.lte(3);
    } finally { await mcp.close(); }
  });

  describe("only safe, plain names are ever displayed", () => {
    const cases: [string, string, string | null][] = [
      ["ordinary", "bob.qie", "bob.qie"],
      ["upper case is folded", "Bob.QIE", "bob.qie"],
      ["subdomain-style", "pay.shop.qie", "pay.shop.qie"],
      ["digits and inner hyphen", "shop-24.qie", "shop-24.qie"],
      ["lookalike Cyrillic letter (U+0430)", "аdmin.qie", null],
      ["emoji", "shop\u{1F4B8}.qie", null],
      ["not a .qie name", "bob.eth", null],
      ["leading hyphen", "-bob.qie", null],
      ["trailing hyphen", "bob-.qie", null],
      ["markup", "<script>.qie", null],
      ["space", "my shop.qie", null],
      ["no label", ".qie", null],
      ["too long", "a".repeat(120) + ".qie", null],
      ["empty", "", null],
    ];
    for (const [label, name, expected] of cases) {
      it(label, async () => {
        const mcp = await startMcp((a) => ({ body: ok(a.address, name) }));
        try {
          const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
          expect(await q.lookupQieId(A(7))).to.equal(expected);
        } finally { await mcp.close(); }
      });
    }
  });

  describe("a service that misbehaves never breaks the page", () => {
    const cases: [string, Reply][] = [
      ["HTTP 500", { status: 500, body: "boom" }],
      ["not JSON at all", { body: "<html>maintenance</html>" }],
      ["a tool error", { body: answer({ status: "invalid_input", message: "bad" }, true) }],
      ["status other than ok", { body: answer({ status: "unresolved", name: "bob.qie" }) }],
      ["name of the wrong type", { body: answer({ status: "ok", name: { x: 1 } }) }],
      ["no result", { body: sse({ jsonrpc: "2.0", id: 1 }) }],
    ];
    for (const [label, reply] of cases) {
      it(`${label} gives no name and does not throw`, async () => {
        const mcp = await startMcp(() => reply);
        try {
          const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
          expect(await q.lookupQieId(A(9))).to.equal(null);
        } finally { await mcp.close(); }
      });
    }
    it("an unreachable service gives no name and does not throw", async () => {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: "http://127.0.0.1:1/mcp" });
      expect(await q.lookupQieId(A(10))).to.equal(null);
    });
    it("also reads a plain JSON body, not only a server-sent-event body", () => {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: "http://127.0.0.1:1/mcp" });
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ status: "ok", name: "plain.qie" }) }] } });
      expect(q.parseReverseLookup(body)).to.equal("plain.qie");
    });
  });

  describe("lookups can be off", () => {
    it("an empty URL turns them off: no request is ever made", async () => {
      const mcp = await startMcp((a) => ({ body: ok(a.address, "bob.qie") }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: "" });
        expect(q.QIE_ID_URL).to.equal(undefined);
        expect(await q.lookupQieId(A(3))).to.equal(null);
        expect(mcp.requests).to.have.length(0);
      } finally { await mcp.close(); }
    });
    it("on a chain other than mainnet nothing is looked up unless a URL is given", async () => {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "31337", NEXT_PUBLIC_QIE_ID_URL: undefined });
      expect(q.QIE_ID_URL).to.equal(undefined);
      expect(await q.lookupQieId(A(4))).to.equal(null);
    });
    it("on mainnet the default is QIE's public server", () => {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: undefined });
      expect(q.QIE_ID_URL).to.equal("https://mcp.qie.digital/mcp");
    });
    it("a value that is not an address is never sent anywhere", async () => {
      const mcp = await startMcp((a) => ({ body: ok(a.address, "bob.qie") }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        for (const bad of ["", "bob.qie", "0x123", "0x" + "g".repeat(40), A(5) + "00"]) expect(await q.lookupQieId(bad)).to.equal(null);
        expect(mcp.requests).to.have.length(0);
      } finally { await mcp.close(); }
    });
  });

  describe("resolving a typed QIE ID, then checking it the other way", () => {
    const resolveAnswer = (name: string, address: string | null, reason?: string) =>
      answer({ network: "mainnet", chainId: 1990, status: "ok", name, address, registry: address ? "wallet" : null, ...(reason ? { reason } : {}) });
    /** A stand-in server: `forward` answers qie_resolve_name, `reverse` answers qie_reverse_lookup. */
    const server = (forward: (name: string) => Reply, reverse: (address: string) => Reply) =>
      startMcp((args, raw) => (raw.params.name === "qie_resolve_name" ? forward((args as any).name) : reverse(args.address)));

    it("asks for the name, then for the address it got, and reports that the two directions agree", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(7)) }), (a) => ({ body: ok(a, "shop.qie") }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        const r = await q.resolveQieName("  Shop.QIE ");
        expect(r).to.deep.include({ status: "resolved", name: "shop.qie", address: A(7) });
        expect((r as any).reverse).to.deep.equal({ kind: "same" });
        expect(typeof r.checkedAt).to.equal("number");
        expect(r.ms).to.be.at.least(0);
        expect(mcp.requests.map((x) => x.raw.params.name)).to.deep.equal(["qie_resolve_name", "qie_reverse_lookup"]);
        expect(mcp.requests[0].raw.params.arguments).to.deep.equal({ name: "shop.qie", network: "mainnet" });
        expect(mcp.requests[1].raw.params.arguments).to.deep.equal({ address: A(7), network: "mainnet" });
      } finally { await mcp.close(); }
    });

    it("says so when the address's own default name is a different one", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(8)) }), (a) => ({ body: ok(a, "other.qie") }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        const r = await q.resolveQieName("shop.qie");
        expect(r.status).to.equal("resolved");
        expect((r as any).reverse).to.deep.equal({ kind: "different", name: "other.qie" });
      } finally { await mcp.close(); }
    });

    it("says so when the address has no name pointing back", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(9)) }), (a) => ({ body: ok(a, null) }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        expect(((await q.resolveQieName("shop.qie")) as any).reverse).to.deep.equal({ kind: "none" });
      } finally { await mcp.close(); }
    });

    it("reports a name with no record as unregistered and asks nothing more", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, null, "QIE ID not found: no record maps this name to an address on mainnet.") }), (a) => ({ body: ok(a, null) }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        const r = await q.resolveQieName("nobody.qie");
        expect(r.status).to.equal("unregistered");
        expect((r as any).reason).to.match(/not found/);
        expect(mcp.requests).to.have.length(1);
      } finally { await mcp.close(); }
    });

    for (const [label, reply] of [
      ["a server error", { status: 500, body: "boom" }],
      ["an answer that is not JSON", { body: "event: message\ndata: nope\n\n" }],
      ["a tool error", { body: answer({ error: "x" }, true) }],
      ["an answer about a different name", { body: resolveAnswer("someone-else.qie", A(3)) }],
      ["the zero address", { body: resolveAnswer("shop.qie", "0x" + "0".repeat(40)) }],
      ["something that is not an address", { body: resolveAnswer("shop.qie", "0x1234") }],
      ["an unfamiliar status", { body: answer({ status: "unresolved", name: "shop.qie", address: null }) }],
    ] as [string, Reply][]) {
      it(`reports ${label} as unavailable, never as a missing name and never as an address`, async () => {
        const mcp = await server(() => reply, (a) => ({ body: ok(a, null) }));
        try {
          const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
          const r = await q.resolveQieName("shop.qie");
          expect(r.status).to.equal("unavailable");
          expect((r as any).address).to.equal(undefined);
        } finally { await mcp.close(); }
      });
    }

    it("asks once per name, in any letter case", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(10)) }), (a) => ({ body: ok(a, "shop.qie") }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        await Promise.all([q.resolveQieName("shop.qie"), q.resolveQieName("SHOP.qie"), q.resolveQieName(" shop.qie")]);
        expect(mcp.requests.filter((x) => x.raw.params.name === "qie_resolve_name")).to.have.length(1);
      } finally { await mcp.close(); }
    });

    it("never sends text that is not a plain QIE ID, and never completes a bare label", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(11)) }), (a) => ({ body: ok(a, null) }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        for (const bad of ["", "shop", "a b.qie", "x..qie", "тест.qie", "0x" + "1".repeat(40), "shop.qie; drop", "a".repeat(100) + ".qie"]) {
          expect((await q.resolveQieName(bad)).status, JSON.stringify(bad)).to.equal("unavailable");
        }
        expect(mcp.requests).to.have.length(0);
      } finally { await mcp.close(); }
    });

    it("with lookups off it makes no request and says why", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(12)) }), (a) => ({ body: ok(a, null) }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: "" });
        const r = await q.resolveQieName("shop.qie");
        expect(r.status).to.equal("unavailable");
        expect((r as any).reason).to.match(/switched off/);
        expect(mcp.requests).to.have.length(0);
      } finally { await mcp.close(); }
    });

    it("keeps forward lookups inside the three-at-a-time limit", async () => {
      const mcp = await server((n) => ({ body: resolveAnswer(n, A(13)), delayMs: 40 }), (a) => ({ body: ok(a, "x.qie"), delayMs: 10 }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        await Promise.all(Array.from({ length: 12 }, (_, i) => q.resolveQieName(`shop${i}.qie`)));
        expect(mcp.maxLive()).to.be.at.most(3);
      } finally { await mcp.close(); }
    });

    it("reads the forward answer strictly", () => {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: "http://127.0.0.1:1/mcp" });
      expect(q.parseResolveName(resolveAnswer("a.qie", A(1)), "a.qie")).to.deep.equal({ address: A(1) });
      expect(q.parseResolveName(resolveAnswer("a.qie", null, "No record."), "a.qie")).to.deep.equal({ address: null, reason: "No record." });
      expect(q.parseResolveName(resolveAnswer("A.QIE", A(1)), "a.qie")).to.deep.equal({ address: A(1) });
      expect(q.parseResolveName(resolveAnswer("b.qie", A(1)), "a.qie")).to.equal(null);
      expect(q.parseResolveName("garbage", "a.qie")).to.equal(null);
      expect(q.parseResolveName(answer({ status: "ok", address: A(1) }), "a.qie")).to.deep.equal({ address: A(1) }); // a body with no name field is accepted: the request named it
    });

    it("remembers which reverse lookups failed, so a missing name is not confused with an unreachable service", async () => {
      const mcp = await startMcp(() => ({ status: 503, body: "down" }));
      try {
        const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: mcp.url });
        expect(await q.lookupQieId(A(20))).to.equal(null);
        expect(q.lookupFailed(A(20))).to.equal(true);
        expect(q.lookupFailed(A(21))).to.equal(false);
      } finally { await mcp.close(); }
    });
  });

  (process.env.LIVE === "1" ? describe : describe.skip)("the live QIE service (LIVE=1)", () => {
    it("returns qie.qie for the holder of that name and no name for an address that has none", async () => {
      const q = load({ NEXT_PUBLIC_CHAIN_ID: "1990", NEXT_PUBLIC_QIE_ID_URL: undefined });
      expect(await q.lookupQieId("0x172083F7f31f82e4B57bA8aCf9822C72BB35b174")).to.equal("qie.qie");
      expect(await q.lookupQieId("0x1d7d7Ee39f730d49E37E718a12E23671A31D280B")).to.equal(null);
    });
  });
});
