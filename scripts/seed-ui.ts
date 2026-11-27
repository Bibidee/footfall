/**
 * Seeds a local `hardhat node` with realistic programme states for UI work and browser tests:
 *   #1  short rehearsal: 2 merchants activated, tier 1 CLAIMED, window ended, tier 2 REFUNDED
 *   #2  7-day pilot-style programme in progress: one tier EARNED and unclaimed, one merchant waiting,
 *       one merchant with an early (non-counting) repeat, one merchant with no payment, one unpaid invoice
 *   #3  stress layout: 50 wallets, very large amounts
 *   #4  spam: one enrolled merchant creates 200 unpaid invoices, another is paid 25 times (extra payments);
 *       the dashboard must cost the same as for a quiet programme
 * Test token only, the node's unlocked accounts, no keys. Prints JSON.
 */
import * as fs from "fs";
import * as path from "path";
import { createPublicClient, createTestClient, createWalletClient, http, parseUnits, type Address, type Hex } from "viem";
import { hardhat } from "viem/chains";
import { Footfall } from "../helper";

const U = (n: string) => parseUnits(n, 6);
const art = (p: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "../artifacts/contracts", p), "utf8"));

async function main() {
  const transport = http("http://127.0.0.1:8545");
  const pub = createPublicClient({ chain: hardhat, transport });
  const test = createTestClient({ chain: hardhat, transport, mode: "hardhat" });
  const accts = await createWalletClient({ chain: hardhat, transport }).getAddresses();
  const [funder, builder, outsider, customer, customer2, m1, m2, m3, m4, m5] = accts;
  const wc = (a: Address) => createWalletClient({ account: a, chain: hardhat, transport });
  const dep = async (a: any, args: any[] = []) => {
    const h = await wc(funder).deployContract({ abi: a.abi, bytecode: a.bytecode as Hex, args });
    const r = await pub.waitForTransactionReceipt({ hash: h });
    return { address: r.contractAddress as Address, block: r.blockNumber };
  };
  const tokenArt = art("mocks/MockERC20.sol/MockERC20.json");
  const token = await dep(tokenArt);
  const ffd = await dep(art("Footfall.sol/Footfall.json"), [token.address]);
  for (const a of accts.slice(0, 10)) {
    const h = await wc(funder).writeContract({ address: token.address, abi: tokenArt.abi, functionName: "mint", args: [a, U("1000")] });
    await pub.waitForTransactionReceipt({ hash: h });
  }
  const ff = (a: Address) => new Footfall(ffd.address, pub, wc(a));
  const now = async () => Number((await pub.getBlock()).timestamp);
  const jump = async (s: number) => { await test.increaseTime({ seconds: s }); await test.mine({ blocks: 1 }); };
  const label = `0x${"00".repeat(32)}` as Hex;

  // ---- #1 rehearsal (2-minute interval, 30-minute window), run to completion
  let t0 = await now();
  const p1 = await ff(funder).createProgram(
    { beneficiary: builder, start: BigInt(t0), end: BigInt(t0 + 1800), minGap: 120n, minAmount: U("0.01") },
    [m1, m2, m3], [{ threshold: 2, amount: U("0.2") }, { threshold: 3, amount: U("0.3") }]);
  for (const m of [m1, m2]) { const i = await ff(m).createInvoice(p1.programId, U("0.01"), label); await ff(customer).payInvoice(p1.programId, i.invoiceId); }
  const early = await ff(m1).createInvoice(p1.programId, U("0.01"), label); await ff(customer).payInvoice(p1.programId, early.invoiceId);
  await jump(130);
  for (const m of [m1, m2]) { const i = await ff(m).createInvoice(p1.programId, U("0.01"), label); await ff(customer).payInvoice(p1.programId, i.invoiceId); }
  await ff(outsider).claim(p1.programId, 1);
  await jump(1800);
  await ff(outsider).refund(p1.programId, 2);

  // ---- #2 pilot-style programme in progress
  t0 = await now();
  const p2 = await ff(funder).createProgram(
    { beneficiary: builder, start: BigInt(t0), end: BigInt(t0 + 7 * 86400), minGap: 86400n, minAmount: U("0.5") },
    [m1, m2, m3, m4, m5], [{ threshold: 2, amount: U("5") }, { threshold: 4, amount: U("20") }]);
  const pay = async (m: Address, who: Address, amt = "0.5") => { const i = await ff(m).createInvoice(p2.programId, U(amt), label); await ff(who).payInvoice(p2.programId, i.invoiceId); return i.invoiceId; };
  await pay(m1, customer); await jump(3600);
  await pay(m2, customer2); await jump(3 * 3600);
  await pay(m3, customer); await jump(2 * 3600);
  await pay(m4, customer2, "0.75"); await jump(3 * 3600);
  await pay(m4, customer, "0.6");           // too early: recorded, does not count
  await jump(20 * 3600);
  await pay(m1, customer2); await jump(2 * 3600);
  await pay(m2, customer);                  // second activation => tier 1 earned
  await jump(3600);
  const unpaid = await ff(m5).createInvoice(p2.programId, U("1.25"), label);   // unpaid, for the checkout page

  // ---- #3 stress programme: 50 wallets and very large amounts (worst-case layout data)
  const { generatePrivateKey, privateKeyToAddress } = await import("viem/accounts");
  const many = Array.from({ length: 50 }, () => privateKeyToAddress(generatePrivateKey()));
  // The first wallet is a real, public address that holds the QIE ID "qie.qie", so a build pointed at QIE's lookup service can show a name.
  many[0] = "0x172083F7f31f82e4B57bA8aCf9822C72BB35b174";
  await wc(funder).writeContract({ address: token.address, abi: tokenArt.abi, functionName: "mint", args: [funder, U("50000000")] });
  t0 = await now();
  const p3 = await ff(funder).createProgram(
    { beneficiary: builder, start: BigInt(t0), end: BigInt(t0 + 30 * 86400), minGap: 7n * 86400n, minAmount: U("1234.567891") },
    many, [{ threshold: 10, amount: U("12345678.123456") }, { threshold: 50, amount: U("23456789.654321") }]);

  // ---- #4 spam programme: invoice spam by one enrolled merchant, many payments to another
  t0 = await now();
  const p4 = await ff(funder).createProgram(
    { beneficiary: builder, start: BigInt(t0), end: BigInt(t0 + 30 * 86400), minGap: 86400n, minAmount: U("0.5") },
    [m1, m2, m3, m4, m5], [{ threshold: 2, amount: U("5") }, { threshold: 4, amount: U("20") }]);
  const pay4 = async (m: Address, who: Address) => { const i = await ff(m).createInvoice(p4.programId, U("0.5"), label); await ff(who).payInvoice(p4.programId, i.invoiceId); };
  await pay4(m1, customer); await pay4(m2, customer2);
  await jump(86400 + 60);
  await pay4(m1, customer2);                                             // m1 activated
  for (let i = 0; i < 25; i++) await pay4(m2, i % 2 ? customer : customer2); // m2: activated by the first of these, then 24 extra payments
  for (let i = 0; i < 200; i++) await ff(m3).createInvoice(p4.programId, U("0.5"), label); // spam that is never paid

  console.log(JSON.stringify({
    token: token.address, footfall: ffd.address, deployBlock: ffd.block.toString(),
    rehearsalId: p1.programId.toString(), pilotId: p2.programId.toString(), stressId: p3.programId.toString(), spamId: p4.programId.toString(), unpaidInvoice: unpaid.invoiceId.toString(),
    accounts: { funder, builder, outsider, customer, customer2, m1, m2, m3, m4, m5 },
  }));
}
main().catch((e) => { console.error(e); process.exit(1); });
