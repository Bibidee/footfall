/**
 * Local UI test harness: deploys MockERC20 + Footfall to a running `hardhat node`, mints test tokens
 * to the node's unlocked accounts and prints JSON. Test tokens only; no real funds, no private keys.
 */
import * as fs from "fs";
import * as path from "path";
import { createPublicClient, createWalletClient, http, parseUnits, type Address, type Hex } from "viem";
import { hardhat } from "viem/chains";

const art = (p: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "../artifacts/contracts", p), "utf8"));
async function main() {
  const transport = http("http://127.0.0.1:8545");
  const pub = createPublicClient({ chain: hardhat, transport });
  const accts = await createWalletClient({ chain: hardhat, transport }).getAddresses();
  const wc = createWalletClient({ account: accts[0], chain: hardhat, transport });
  const dep = async (a: any, args: any[] = []) => {
    const h = await wc.deployContract({ abi: a.abi, bytecode: a.bytecode as Hex, args });
    const r = await pub.waitForTransactionReceipt({ hash: h });
    return { address: r.contractAddress as Address, block: r.blockNumber };
  };
  const tokenArt = art("mocks/MockERC20.sol/MockERC20.json");
  const token = await dep(tokenArt);
  const ff = await dep(art("Footfall.sol/Footfall.json"), [token.address]);
  for (const a of accts.slice(0, 10)) {
    const h = await wc.writeContract({ address: token.address, abi: tokenArt.abi, functionName: "mint", args: [a, parseUnits("1000", 6)] });
    await pub.waitForTransactionReceipt({ hash: h });
  }
  console.log(JSON.stringify({ token: token.address, footfall: ff.address, deployBlock: ff.block.toString(), accounts: accts.slice(0, 10) }));
}
main().catch((e) => { console.error(e); process.exit(1); });
