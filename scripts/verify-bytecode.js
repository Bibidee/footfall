/**
 * Is the contract on chain the contract in this repository? Read-only: needs no key and spends nothing.
 *
 *   npm run compile && node scripts/verify-bytecode.js            (RPC=<url> to use another endpoint)
 *
 * Compares the runtime bytecode at the deployed address with the compiler's output for contracts/Footfall.sol, ignoring the
 * immutable slots (the settlement token's address is written into the code at deployment) and checking that every slot holds
 * the token address recorded in deployments/qie-1990.json. The compiler's metadata hash sits at the end of the code and covers
 * every byte of the source and the compiler settings, so identical code also means identical source.
 * Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node's built-in fetch ignores HTTPS_PROXY otherwise).
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dep = JSON.parse(fs.readFileSync(path.join(root, "deployments/qie-1990.json"), "utf8"));
const RPC = process.env.RPC ?? "https://rpc1mainnet.qie.digital";

(async () => {
  const artifactPath = path.join(root, "artifacts/contracts/Footfall.sol/Footfall.json");
  if (!fs.existsSync(artifactPath)) { console.error("No compiler output found. Run `npm run compile` first."); process.exit(2); }
  const local = JSON.parse(fs.readFileSync(artifactPath, "utf8")).deployedBytecode.slice(2).toLowerCase();

  // The byte ranges the compiler leaves empty for immutables.
  let refs = [];
  const infoDir = path.join(root, "artifacts/build-info");
  for (const f of fs.readdirSync(infoDir).filter((n) => n.endsWith(".json") && !n.endsWith(".output.json"))) {
    const out = JSON.parse(fs.readFileSync(path.join(infoDir, f), "utf8")).output?.contracts?.["contracts/Footfall.sol"]?.Footfall?.evm?.deployedBytecode;
    if (out) { refs = Object.values(out.immutableReferences ?? {}).flat(); break; }
  }

  const res = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getCode", params: [dep.address, "latest"] }) })).json();
  const chain = String(res.result ?? "").slice(2).toLowerCase();

  const results = [];
  const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
  check(`code exists at ${dep.address}`, chain.length > 0, `${chain.length / 2} bytes`);
  check("same length as the compiler's output", chain.length === local.length, `${chain.length / 2} vs ${local.length / 2} bytes`);
  const masked = (hex) => { const a = [...hex]; for (const r of refs) for (let i = r.start * 2; i < (r.start + r.length) * 2; i++) a[i] = "x"; return a.join(""); };
  check(`identical outside the ${refs.length} immutable slots`, chain.length === local.length && masked(chain) === masked(local));
  const slots = new Set(refs.map((r) => chain.slice(r.start * 2, (r.start + r.length) * 2)));
  const token = dep.token.toLowerCase().slice(2).padStart(64, "0");
  check("every immutable slot holds the settlement token address from deployments/qie-1990.json", slots.size === 1 && slots.has(token), dep.token);
  check("compiler metadata hash (covers the source and settings) is the same", chain.slice(-106) === local.slice(-106));
  const bad = results.filter((r) => !r).length;
  console.log(bad ? `\n${bad} of ${results.length} checks FAILED: the deployed code is not this repository's source` : `\nThe contract at ${dep.address} is the compiled contracts/Footfall.sol of this repository.`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
