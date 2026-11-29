import { expect } from "chai";
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";
import { TransactionReverted } from "../helper";
import { classifyFailure } from "../web/lib/txkind";
import { TX_RECORD_TTL_MS, clearTx, loadTx, saveTx, txRecordKey, type KV } from "../web/lib/txstore";

// A transaction hash is public. Remembering it across a reload keeps a person from being invited to send money twice, and these tests pin
// down what is remembered (a hash, a label, a time), for whom (chain, contract, account, operation), and for how long.

const mem = (): KV & { data: Map<string, string> } => { const data = new Map<string, string>(); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }; };
const H = `0x${"ab".repeat(32)}` as `0x${string}`;
const C = "0x00000000000000000000000000000000000000C0", A1 = "0x00000000000000000000000000000000000000A1", A2 = "0x00000000000000000000000000000000000000A2";
const now = 1_800_000_000_000;

describe("web/lib/txstore: remembering a public transaction hash across a reload", () => {
  it("round-trips a hash, a label and a time, and nothing else", () => {
    const s = mem(), k = txRecordKey(1990, C, A1, "create-programme");
    saveTx(s, k, { hash: H, label: "Programme created", at: now });
    expect(loadTx(s, k, now + 1000)).to.deep.equal({ hash: H, label: "Programme created", at: now });
    expect(Object.keys(JSON.parse(s.data.get(k)!)).sort()).to.deep.equal(["at", "hash", "label"]);
  });

  it("is scoped to chain, contract, account and operation: another wallet, network or action sees nothing", () => {
    const s = mem();
    saveTx(s, txRecordKey(1990, C, A1, "create-programme"), { hash: H, label: "x", at: now });
    for (const other of [txRecordKey(1990, C, A2, "create-programme"), txRecordKey(1, C, A1, "create-programme"), txRecordKey(1990, "0x00000000000000000000000000000000000000C1", A1, "create-programme"), txRecordKey(1990, C, A1, "approve-qusdc")]) {
      expect(loadTx(s, other, now)).to.equal(undefined);
    }
    expect(txRecordKey(1990, C.toUpperCase().replace("0X", "0x"), A1, "op")).to.equal(txRecordKey(1990, C.toLowerCase(), A1.toLowerCase(), "op"));
  });

  it("expires after a week and refuses a record dated in the future", () => {
    const s = mem(), k = txRecordKey(1990, C, A1, "op");
    saveTx(s, k, { hash: H, label: "x", at: now });
    expect(loadTx(s, k, now + TX_RECORD_TTL_MS - 1)).to.not.equal(undefined);
    expect(loadTx(s, k, now + TX_RECORD_TTL_MS + 1)).to.equal(undefined);
    expect(s.data.has(k), "an expired record is removed").to.equal(false);
    saveTx(s, k, { hash: H, label: "x", at: now + 10 * 3600_000 });
    expect(loadTx(s, k, now)).to.equal(undefined);
  });

  it("ignores and removes a record that is not a hash, a label and a time", () => {
    const s = mem(), k = txRecordKey(1990, C, A1, "op");
    for (const bad of ["not json", JSON.stringify({ hash: "0x12", label: "x", at: now }), JSON.stringify({ hash: H, label: 5, at: now }), JSON.stringify({ hash: H, label: "x" })]) {
      s.setItem(k, bad);
      expect(loadTx(s, k, now)).to.equal(undefined);
    }
  });

  it("clearing forgets it, and blocked or missing storage never throws", () => {
    const s = mem(), k = txRecordKey(1990, C, A1, "op");
    saveTx(s, k, { hash: H, label: "x", at: now }); clearTx(s, k);
    expect(loadTx(s, k, now)).to.equal(undefined);
    const broken: KV = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(() => { saveTx(broken, k, { hash: H, label: "x", at: now }); clearTx(broken, k); }).to.not.throw();
    expect(loadTx(broken, k, now)).to.equal(undefined);
    expect(loadTx(undefined, k, now)).to.equal(undefined);
  });
});

describe("web/lib/txkind: why nothing was sent", () => {
  it("separates a declined signature, a refused simulation, a mined revert and anything else", () => {
    expect(classifyFailure(new BaseError("x", { cause: new UserRejectedRequestError(new Error("denied")) }))).to.equal("rejected");
    expect(classifyFailure(Object.assign(new Error("user rejected"), { code: 4001 }))).to.equal("other"); // not a viem error: no claim
    expect(classifyFailure(new BaseError("x", { cause: new ContractFunctionRevertedError({ abi: [], functionName: "f", data: "0x" }) }))).to.equal("simulation");
    expect(classifyFailure(new TransactionReverted(`0x${"cd".repeat(32)}` as `0x${string}`))).to.equal("mined-revert");
    expect(classifyFailure(new Error("network timeout"))).to.equal("other");
  });
});
