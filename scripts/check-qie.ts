/**
 * Read-only mainnet checks for spec tests T1 (chain id, eth_getLogs range) and the read parts of T2
 * (QUSDC code, decimals). The write parts of T1/T2/T3/T5 need a funded key and a wallet, and are
 * NOT performed here. Run: npm run check:qie
 */
import { createPublicClient, http, parseAbi } from "viem";
import { qieMainnet, QUSDC_ADDRESS } from "../helper/chain";

const erc20 = parseAbi([
  "function decimals() view returns (uint8)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
]);

async function main() {
  const rpc = process.env.QIE_RPC_URL ?? qieMainnet.rpcUrls.default.http[0];
  const client = createPublicClient({ chain: qieMainnet, transport: http(rpc) });
  const out: Record<string, unknown> = { rpc };

  out.chainId = await client.getChainId();
  if (out.chainId !== 1990) throw new Error(`unexpected chain id ${out.chainId}`);

  const head = await client.getBlockNumber();
  out.head = head.toString();

  const code = await client.getBytecode({ address: QUSDC_ADDRESS });
  out.qusdcHasCode = !!code && code !== "0x";
  out.qusdcCodeBytes = code ? (code.length - 2) / 2 : 0;
  out.qusdc = {
    name: await client.readContract({ address: QUSDC_ADDRESS, abi: erc20, functionName: "name" }),
    symbol: await client.readContract({ address: QUSDC_ADDRESS, abi: erc20, functionName: "symbol" }),
    decimals: await client.readContract({ address: QUSDC_ADDRESS, abi: erc20, functionName: "decimals" }),
    totalSupply: (await client.readContract({ address: QUSDC_ADDRESS, abi: erc20, functionName: "totalSupply" })).toString(),
  };

  // T1: eth_getLogs over >= 5000 blocks. Try widening ranges and report the largest that works.
  const ranges: bigint[] = [5_000n, 10_000n, 50_000n, 100_000n];
  const logResults: Record<string, string> = {};
  for (const r of ranges) {
    const from = head > r ? head - r : 0n;
    try {
      const logs = await client.getLogs({ address: QUSDC_ADDRESS, fromBlock: from, toBlock: head });
      logResults[r.toString()] = `ok (${logs.length} logs)`;
    } catch (e) {
      logResults[r.toString()] = `FAILED: ${(e as Error).message.split("\n")[0]}`;
    }
  }
  out.getLogsRanges = logResults;
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
