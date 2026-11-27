/**
 * Deploys Footfall with a single fixed settlement token.
 *   QIE mainnet: DEPLOYER_PRIVATE_KEY=... npx hardhat run scripts/deploy.ts --network qie
 *   Local:       npx hardhat run scripts/deploy.ts            (deploys a mock 6-decimal token)
 * Refuses to deploy on chain 1990 unless the token has code and decimals() == 6.
 */
import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("no deployer account: set DEPLOYER_PRIVATE_KEY (never commit it)");
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  console.log(`network=${network.name} chainId=${chainId} deployer=${deployer.address}`);

  let tokenAddress = process.env.QUSDC_ADDRESS;
  if (chainId === 31337) {
    const t = await (await ethers.getContractFactory("MockERC20")).deploy();
    await t.waitForDeployment();
    tokenAddress = await t.getAddress();
    console.log(`local mock token ${tokenAddress}`);
  }
  if (!tokenAddress) throw new Error("QUSDC_ADDRESS not set");
  if (chainId !== 31337 && chainId !== 1990) throw new Error(`refusing to deploy on chain ${chainId}`);

  const code = await ethers.provider.getCode(tokenAddress);
  if (code === "0x") throw new Error("token address has no code");
  const decimals = await new ethers.Contract(tokenAddress, ["function decimals() view returns (uint8)"], ethers.provider).decimals();
  if (Number(decimals) !== 6) throw new Error(`token decimals ${decimals} != 6`);

  const ff = await (await ethers.getContractFactory("Footfall")).deploy(tokenAddress);
  const tx = ff.deploymentTransaction();
  await ff.waitForDeployment();
  const address = await ff.getAddress();
  const receipt = await tx!.wait();
  console.log(`Footfall deployed at ${address} (block ${receipt!.blockNumber}, tx ${tx!.hash})`);

  const record = { chainId, address, token: tokenAddress, deployBlock: receipt!.blockNumber, deployTx: tx!.hash };
  const file = path.join(__dirname, "..", "deployments", chainId === 1990 ? "qie-1990.json" : "local.local.json");
  fs.writeFileSync(file, JSON.stringify(record, null, 2) + "\n");
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
