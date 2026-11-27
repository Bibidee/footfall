/**
 * Staged runner for the funded rehearsal on QIE mainnet (also runnable on a local node with LOCAL=1).
 *   npx ts-node scripts/mainnet.ts preflight | g1 | pilot
 * Deployment itself is `npm run deploy:qie`, followed by `npx hardhat verify`.
 * Keys: DEPLOYER_PRIVATE_KEY from .env (the funder). Helper wallets (builder, three merchants, customer)
 * are generated into .keys.local.json (gitignored). Throwaway keys only; never commit them.
 */
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";
import {
  createPublicClient, createWalletClient, erc20Abi, formatEther, formatUnits, http, keccak256, parseEther, parseUnits, toHex,
  type Address, type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { Footfall, explainError } from "../helper";
import { QUSDC_ADDRESS, qieMainnet } from "../helper/chain";

dotenv.config();
const LOCAL = process.env.LOCAL === "1";
const chain = LOCAL ? hardhat : qieMainnet;
const rpc = LOCAL ? "http://127.0.0.1:8545" : process.env.QIE_RPC_URL ?? qieMainnet.rpcUrls.default.http[0];
const pub = createPublicClient({ chain, transport: http(rpc) });
const root = path.join(__dirname, "..");
const U = (n: string) => parseUnits(n, 6);
const log = (...a: unknown[]) => console.log(...a);
const explorer = (h: string) => `https://mainnet.qie.digital/tx/${h}`;

const deployerKey = process.env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
if (!deployerKey) throw new Error("DEPLOYER_PRIVATE_KEY missing in .env");
const deployer = privateKeyToAccount(deployerKey);

const keysFile = path.join(root, ".keys.local.json");
const keys: Record<string, Hex> = fs.existsSync(keysFile) ? JSON.parse(fs.readFileSync(keysFile, "utf8")) : {};
for (const r of ["builder", "m1", "m2", "m3", "customer"]) keys[r] = keys[r] ?? generatePrivateKey();
fs.writeFileSync(keysFile, JSON.stringify(keys, null, 2), { mode: 0o600 });
const acct = (r: string) => privateKeyToAccount(keys[r]);
const wallet = (a: ReturnType<typeof privateKeyToAccount>) => createWalletClient({ account: a, chain, transport: http(rpc) });

const depFile = path.join(root, "deployments", LOCAL ? "local.local.json" : "qie-1990.json");
const stateFile = path.join(root, "deployments", LOCAL ? "pilot-local.local.json" : "pilot-qie-1990.json");
const state: Record<string, any> = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : { txs: {} };
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");

const tokenAddr = (): Address => (LOCAL ? (JSON.parse(fs.readFileSync(depFile, "utf8")).token as Address) : QUSDC_ADDRESS);
const bal = (a: Address) => pub.readContract({ address: tokenAddr(), abi: erc20Abi, functionName: "balanceOf", args: [a] });
let gasSpent = 0n;
async function send(label: string, p: Promise<Hex>): Promise<Hex> {
  const hash = await p;
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} reverted: ${hash}`);
  gasSpent += r.gasUsed * r.effectiveGasPrice;
  state.txs[label] = hash;
  log(`  ${label}: ${LOCAL ? hash : explorer(hash)}`);
  save();
  return hash;
}
const now = async () => (await pub.getBlock({ blockTag: "latest" })).timestamp;
async function waitUntil(ts: bigint) {
  if (LOCAL) {
    await pub.request({ method: "evm_increaseTime" as never, params: [Number(ts - (await now())) + 1] as never });
    await pub.request({ method: "evm_mine" as never, params: [] as never });
    return;
  }
  while ((await now()) < ts) { log(`  waiting ${ts - (await now())}s…`); await new Promise((r) => setTimeout(r, 15000)); }
}

async function preflight() {
  log("chain", await pub.getChainId(), "rpc", rpc);
  log("deployer (funder):", deployer.address);
  log("QIE :", formatEther(await pub.getBalance({ address: deployer.address })));
  log("QUSDC:", formatUnits(await bal(deployer.address), 6));
  for (const r of ["builder", "m1", "m2", "m3", "customer"]) log(r.padEnd(9), acct(r).address);
}

async function fundGas() {
  for (const r of ["m1", "m2", "m3", "customer"]) {
    if ((await pub.getBalance({ address: acct(r).address })) < parseEther("0.02")) {
      await send(`gas-${r}`, wallet(deployer).sendTransaction({ to: acct(r).address, value: parseEther("0.03") }));
    }
  }
}

/** G1 technical: exact transfer accounting with real QUSDC (spec T2, EOA level), plus wallet writes. */
async function g1() {
  await fundGas();
  const t = tokenAddr();
  const customer = acct("customer"), m1 = acct("m1"), m2 = acct("m2");
  const dec = await pub.readContract({ address: t, abi: erc20Abi, functionName: "decimals" });
  if (dec !== 6) throw new Error(`decimals ${dec} != 6`);
  const amt = U("0.02");
  const c0 = await bal(customer.address);
  await send("g1-transfer", wallet(deployer).writeContract({ address: t, abi: erc20Abi, functionName: "transfer", args: [customer.address, amt], gas: 150_000n }));
  const exactTransfer = (await bal(customer.address)) - c0 === amt;
  await send("g1-approve", wallet(customer).writeContract({ address: t, abi: erc20Abi, functionName: "approve", args: [m1.address, amt], gas: 150_000n }));
  const a0 = await bal(customer.address), b0 = await bal(m2.address);
  await send("g1-transferFrom", wallet(m1).writeContract({ address: t, abi: erc20Abi, functionName: "transferFrom", args: [customer.address, m2.address, amt], gas: 150_000n }));
  const exactFrom = a0 - (await bal(customer.address)) === amt && (await bal(m2.address)) - b0 === amt;
  const allowanceLeft = await pub.readContract({ address: t, abi: erc20Abi, functionName: "allowance", args: [customer.address, m1.address] });
  state.g1 = { exactTransfer, exactTransferFrom: exactFrom, allowanceConsumed: allowanceLeft === 0n, gasSpentWei: gasSpent.toString() };
  save();
  log("G1:", JSON.stringify(state.g1));
  if (!exactTransfer || !exactFrom) throw new Error("G1 FAILED: token does not account exactly. Do not fund a programme.");
}

async function pilot() {
  if (!state.g1?.exactTransfer || !state.g1?.exactTransferFrom) throw new Error("run g1 first (gate G1 must pass)");
  const dep = JSON.parse(fs.readFileSync(depFile, "utf8"));
  const addr = dep.address as Address;
  const ffD = new Footfall(addr, pub, wallet(deployer));
  const ff = (r: string) => new Footfall(addr, pub, wallet(acct(r)));
  const label = keccak256(toHex("footfall-rehearsal")); // refHash tag on every invoice: marks this as a rehearsal
  await fundGas();
  const need = U("0.08"); // 5 invoice payments of 0.01 plus slack
  const have = await bal(acct("customer").address);
  if (have < need) await send("fund-customer", wallet(deployer).writeContract({ address: tokenAddr(), abi: erc20Abi, functionName: "transfer", args: [acct("customer").address, need - have], gas: 150_000n }));

  const t0 = await now();
  const end = t0 + 900n; // 15 minutes
  const created = await ffD.createProgram(
    { beneficiary: acct("builder").address, start: t0, end, minGap: 120n, minAmount: U("0.01") },
    [acct("m1").address, acct("m2").address, acct("m3").address],
    [{ threshold: 2, amount: U("0.2") }, { threshold: 3, amount: U("0.3") }],
    { onHash: (h) => log("  createProgram tx", LOCAL ? h : explorer(h)) },
  );
  const pid = created.programId;
  state.programId = pid.toString(); state.policyHash = created.policyHash; state.end = end.toString(); state.createTx = created.hash;
  state.note = "REHEARSAL programme: 2-minute interval, own wallets, excluded from any traction claim.";
  save();
  log("programme", pid.toString(), "policy", created.policyHash);
  const escrow0 = await ffD.escrow(pid);
  log("escrow", escrow0.map((x) => formatUnits(x, 6)).join(" "));

  // Negative demo: the customer is not enrolled; the pre-flight simulation must catch it, nothing is sent.
  try { await ff("customer").createInvoice(pid, U("0.01"), label); state.nonRosterRejected = false; }
  catch (e) { state.nonRosterRejected = true; state.nonRosterReason = explainError(e); log("non-roster invoice blocked:", state.nonRosterReason); }
  save();

  const inv: Record<string, bigint[]> = { m1: [], m2: [], m3: [] };
  for (const r of ["m1", "m2"]) {
    const x = await ff(r).createInvoice(pid, U("0.01"), label); inv[r].push(x.invoiceId);
    const p = await ff("customer").payInvoice(pid, x.invoiceId); state.txs[`pay1-${r}`] = p.hash; log(`  pay1-${r}`, LOCAL ? p.hash : explorer(p.hash));
  }
  const first = (await ffD.getMerchant(pid, acct("m1").address)).firstPaidAt;
  // early repeat (before the interval) must not activate
  const early = await ff("m1").createInvoice(pid, U("0.01"), label);
  await ff("customer").payInvoice(pid, early.invoiceId);
  state.earlyRepeatActivated = (await ffD.getMerchant(pid, acct("m1").address)).activated;
  log("early repeat activated?", state.earlyRepeatActivated);
  await waitUntil(BigInt(first) + 121n);
  for (const r of ["m1", "m2"]) {
    const x = await ff(r).createInvoice(pid, U("0.01"), label);
    const p = await ff("customer").payInvoice(pid, x.invoiceId); state.txs[`pay2-${r}`] = p.hash; log(`  pay2-${r}`, LOCAL ? p.hash : explorer(p.hash));
  }
  const prog = await ffD.getProgram(pid);
  log("activated", prog.activatedCount, "tier1", await ffD.tierState(pid, 1), "tier2", await ffD.tierState(pid, 2));
  const b0 = await bal(acct("builder").address);
  const c = await ffD.claim(pid, 1, { onHash: () => undefined }); state.txs["claim-tier1"] = c.hash; log("  claim-tier1", LOCAL ? c.hash : explorer(c.hash));
  state.builderReceived = ((await bal(acct("builder").address)) - b0).toString();
  try { await ffD.refund(pid, 2); state.earlyRefundBlocked = false; } catch (e) { state.earlyRefundBlocked = true; log("early refund blocked:", explainError(e)); }
  await waitUntil(end);
  const f0 = await bal(deployer.address);
  const rf = await ffD.refund(pid, 2); state.txs["refund-tier2"] = rf.hash; log("  refund-tier2", LOCAL ? rf.hash : explorer(rf.hash));
  state.funderRefunded = ((await bal(deployer.address)) - f0).toString();
  const e = await ffD.escrow(pid);
  state.finalEscrow = e.map((x) => x.toString());
  state.gasSpentWei = gasSpent.toString();
  save();
  log("builder received", formatUnits(BigInt(state.builderReceived), 6), "| funder refunded", formatUnits(BigInt(state.funderRefunded), 6), "| remaining escrow", formatUnits(e[5], 6));
  log("gas spent this run (QIE):", formatEther(gasSpent));
}

/** Deploys with viem (Hardhat's own provider does not use the sandbox proxy; same bytecode and settings). */
async function deploy() {
  const art = JSON.parse(fs.readFileSync(path.join(root, "artifacts/contracts/Footfall.sol/Footfall.json"), "utf8"));
  const token = tokenAddr();
  const dec = await pub.readContract({ address: token, abi: erc20Abi, functionName: "decimals" });
  if (dec !== 6) throw new Error("token decimals != 6");
  if (!state.g1?.exactTransfer) throw new Error("run g1 first");
  const w = wallet(deployer);
  const data = { abi: art.abi, bytecode: art.bytecode as Hex, args: [token] } as const;
  const hash = await w.deployContract({ ...data, gas: 3_000_000n });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success" || !r.contractAddress) throw new Error(`deploy failed ${hash}`);
  const rec = { chainId: chain.id, address: r.contractAddress, token, deployBlock: Number(r.blockNumber), deployTx: hash, gasUsed: r.gasUsed.toString() };
  fs.writeFileSync(depFile, JSON.stringify(rec, null, 2) + "\n");
  log("deployed", rec.address, "block", rec.deployBlock, LOCAL ? hash : explorer(hash), "gas", rec.gasUsed);
}

/** Submits standard-json-input to the Blockscout-compatible explorer for source verification. */
async function verify() {
  const dep = JSON.parse(fs.readFileSync(depFile, "utf8"));
  const dir = path.join(root, "artifacts/build-info");
  const bi = fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))).find((b) => b.output?.contracts?.["contracts/Footfall.sol"]);
  if (!bi) throw new Error("build-info not found; run npm run compile");
  const coder = (await import("viem")).encodeAbiParameters([{ type: "address" }], [dep.token]).slice(2);
  const form = new FormData();
  form.set("compiler_version", `v${bi.solcLongVersion}`);
  form.set("contract_name", "Footfall");
  form.set("autodetect_constructor_args", "false");
  form.set("constructor_args", coder);
  form.set("license_type", "mit");
  form.set("files[0]", new Blob([JSON.stringify(bi.input)], { type: "application/json" }), "input.json");
  const base = "https://mainnet.qie.digital";
  const res = await fetch(`${base}/api/v2/smart-contracts/${dep.address}/verification/via/standard-input`, { method: "POST", body: form });
  log("submit:", res.status, (await res.text()).slice(0, 300));
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 8000));
    const j: any = await (await fetch(`${base}/api/v2/smart-contracts/${dep.address}`)).json();
    log("is_verified:", j.is_verified, "| name:", j.name);
    if (j.is_verified) { state.verified = { address: dep.address, url: `${base}/address/${dep.address}?tab=contract` }; save(); return; }
  }
  throw new Error("not verified after polling");
}

const stage = process.argv[2];
({ preflight, g1, deploy, verify, pilot } as Record<string, () => Promise<void>>)[stage]?.().then(() => process.exit(0)).catch((e) => { console.error(explainError(e)); console.error(e); process.exit(1); });
if (!["preflight", "g1", "deploy", "verify", "pilot"].includes(stage)) { console.error("usage: mainnet.ts preflight|g1|deploy|verify|pilot"); process.exit(1); }
