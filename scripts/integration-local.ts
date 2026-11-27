/**
 * End-to-end check of the viem helper against a real JSON-RPC node (hardhat node on localhost).
 * Start a node first:  npx hardhat node     then:  npx ts-node scripts/integration-local.ts
 * Uses the node's unlocked accounts; no private keys are involved.
 */
import * as fs from "fs";
import * as path from "path";
import { createPublicClient, createTestClient, createWalletClient, http, parseUnits, type Address, type Hex } from "viem";
import { hardhat } from "viem/chains";
import { Footfall, TierState, explainError } from "../helper";

const U = (n: string) => parseUnits(n, 6);
const art = (p: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "../artifacts/contracts", p), "utf8"));
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
  if (!ok) failures++;
}

async function main() {
  const transport = http("http://127.0.0.1:8545");
  const publicClient = createPublicClient({ chain: hardhat, transport });
  const testClient = createTestClient({ chain: hardhat, transport, mode: "hardhat" });
  const accts = await createWalletClient({ chain: hardhat, transport }).getAddresses();
  const [funder, builder, outsider, c1, , m1, m2, m3, m4, m5] = accts;
  const wc = (a: Address) => createWalletClient({ account: a, chain: hardhat, transport });

  const tokenArt = art("mocks/MockERC20.sol/MockERC20.json");
  const ffArt = art("Footfall.sol/Footfall.json");
  const dep = async (a: any, args: any[] = []) => {
    const hash = await wc(funder).deployContract({ abi: a.abi, bytecode: a.bytecode as Hex, args });
    return (await publicClient.waitForTransactionReceipt({ hash })).contractAddress as Address;
  };
  const token = await dep(tokenArt);
  const ffAddr = await dep(ffArt, [token]);
  for (const to of [funder, c1]) {
    const h = await wc(funder).writeContract({ address: token, abi: tokenArt.abi, functionName: "mint", args: [to, U("1000")] });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }
  const deployBlock = await publicClient.getBlockNumber();

  const ff = (a: Address) => new Footfall(ffAddr, publicClient, wc(a));
  const now = (await publicClient.getBlock()).timestamp;
  const roster = [m1, m2, m3, m4, m5];
  const created = await ff(funder).createProgram(
    { beneficiary: builder, start: now, end: now + 7n * 86400n, minGap: 86400n, minAmount: U("0.5") },
    roster,
    [{ threshold: 2, amount: U("5") }, { threshold: 4, amount: U("20") }],
  );
  check("createProgram (auto-approve, escrow 25)", (await ff(funder).escrow(created.programId))[0] === U("25"));
  const pid = created.programId;

  // pre-flight simulation of a non-roster invoice surfaces a readable reason, nothing is sent
  try {
    await ff(outsider).createInvoice(pid, U("1"));
    check("non-roster createInvoice is blocked", false);
  } catch (e) {
    check("non-roster createInvoice blocked by simulation", explainError(e).includes("not enrolled"), explainError(e));
  }
  check("no invoice created by the rejected call", (await ff(funder).getProgram(pid)).invoiceCount === 0n);

  async function activate(m: Address) {
    const a = await ff(m).createInvoice(pid, U("1"));
    await ff(c1).payInvoice(pid, a.invoiceId);
    await testClient.increaseTime({ seconds: 86400 });
    await testClient.mine({ blocks: 1 });
    const b = await ff(m).createInvoice(pid, U("1"));
    await ff(c1).payInvoice(pid, b.invoiceId);
  }
  const inv = await ff(m1).createInvoice(pid, U("1"), `0x${"ab".repeat(32)}` as Hex);
  let st = await ff(c1).getInvoiceStatus(pid, inv.invoiceId);
  check("invoice payable before payment", st.payable && !st.paid);
  await ff(c1).payInvoice(pid, inv.invoiceId);
  st = await ff(c1).getInvoiceStatus(pid, inv.invoiceId);
  check("invoice paid, payer recorded", st.paid && st.payer.toLowerCase() === c1.toLowerCase());
  const prog1 = await ff(m1).getActivationProgress(pid, m1);
  check("first payment recorded, repeat time computed", !!prog1.firstPaidAt && prog1.repeatEligibleAt === BigInt(prog1.firstPaidAt!) + 86400n && !prog1.activated);
  try {
    await ff(c1).payInvoice(pid, inv.invoiceId);
    check("double-pay blocked", false);
  } catch (e) { check("double-pay blocked by simulation", explainError(e).includes("already been paid")); }

  await testClient.increaseTime({ seconds: 86400 });
  await testClient.mine({ blocks: 1 });
  const again = await ff(m1).createInvoice(pid, U("1"));
  await ff(c1).payInvoice(pid, again.invoiceId);
  check("m1 activated after interval", (await ff(m1).getActivationProgress(pid, m1)).activated);
  await activate(m2);
  check("tier 1 EARNED at 2 activations", (await ff(funder).tierState(pid, 1)) === TierState.EARNED);
  check("tier 2 UNMET", (await ff(funder).tierState(pid, 2)) === TierState.UNMET);

  const before = await publicClient.readContract({ address: token, abi: tokenArt.abi, functionName: "balanceOf", args: [builder] }) as bigint;
  await ff(outsider).claim(pid, 1);
  const after = await publicClient.readContract({ address: token, abi: tokenArt.abi, functionName: "balanceOf", args: [builder] }) as bigint;
  check("anyone's claim pays the beneficiary 5 QUSDC-units", after - before === U("5"));
  try { await ff(funder).refund(pid, 2); check("early refund blocked", false); }
  catch (e) { check("early refund blocked by simulation", explainError(e).includes("not ended")); }

  const logs = await ff(funder).getProgramLogs(pid, deployBlock, undefined, 100n);
  const names = logs.map((l) => l.eventName);
  check("event log paging reconstructs history",
    names.includes("ProgramCreated") && names.filter((n) => n === "MerchantActivated").length === 2 && names.includes("TierEarned") && names.includes("Claimed"),
    names.join(","));

  console.log(failures === 0 ? "\nALL INTEGRATION CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
