import { createClient, custom, erc20Abi, type Address, type Chain } from "viem";
import { getBlock, readContract } from "viem/actions";
import { footfallAbi, type Footfall } from "../../helper";
import { crossCheck, type Agreement, type Endpoint, type SourceReport } from "./rpc";

/**
 * Is the escrow solvent? What the contract holds in the settlement token against what it records as owed, both read at ONE block so
 * the two numbers describe the same moment. Read-only, exact integers. The interface cannot stop anyone from interacting with the
 * contract directly and has no emergency control; a deficit can only be reported.
 */
export type Solvency = {
  block: bigint;
  /** Chain time of that block, seconds. */
  blockTime: number;
  holdings: bigint;
  liabilities: bigint;
  /** holdings - liabilities; negative is a deficit. */
  surplus: bigint;
  solvent: boolean;
  /** Wall clock when the reading was made, ms. */
  verifiedAt: number;
};

export async function readSolvency(read: Footfall): Promise<Solvency> {
  const pc = read.publicClient;
  const attempt = async (blockNumber: bigint) => {
    const [token, liabilities] = await Promise.all([
      pc.readContract({ address: read.address, abi: footfallAbi, functionName: "TOKEN", blockNumber }),
      pc.readContract({ address: read.address, abi: footfallAbi, functionName: "totalOpenLiabilities", blockNumber }),
    ]);
    const [holdings, block] = await Promise.all([
      pc.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [read.address], blockNumber }),
      pc.getBlock({ blockNumber }),
    ]);
    return { liabilities: liabilities as bigint, holdings: holdings as bigint, blockTime: Number(block.timestamp) };
  };
  const head = await pc.getBlockNumber();
  let block = head;
  let r;
  try { r = await attempt(block); } catch { block = head - 1n; r = await attempt(block); } // a node a block behind its own head: use the block it surely has
  const surplus = r.holdings - r.liabilities;
  return { block, blockTime: r.blockTime, holdings: r.holdings, liabilities: r.liabilities, surplus, solvent: surplus >= 0n, verifiedAt: Date.now() };
}

/**
 * The same reading, asked of more than one node at ONE block (the lowest head minus two, a block every live node has) and compared on the
 * block's hash and on the figures. Two or more nodes that agree confirm it; one node alone is said to be alone; nodes that contradict each
 * other give no verdict at all, because showing either figure would be choosing between contradicting answers.
 */
export type SolvencyReading = { solvency?: Solvency; agreement: Agreement; note: string; sources: SourceReport[] };

export async function readSolvencyChecked(contract: Address, endpoints: Endpoint[], chain: Chain): Promise<SolvencyReading> {
  const c = await crossCheck(endpoints, chain.id, async (request, block) => {
    const client = createClient({ chain, transport: custom({ request: request as never }, { retryCount: 0 }) });
    const token = (await readContract(client, { address: contract, abi: footfallAbi, functionName: "TOKEN", blockNumber: block })) as Address;
    const [liabilities, holdings, b] = await Promise.all([
      readContract(client, { address: contract, abi: footfallAbi, functionName: "totalOpenLiabilities", blockNumber: block }),
      readContract(client, { address: token, abi: erc20Abi, functionName: "balanceOf", args: [contract], blockNumber: block }),
      getBlock(client, { blockNumber: block }),
    ]);
    return { token, liabilities: liabilities as bigint, holdings: holdings as bigint, blockTime: Number(b.timestamp) };
  });
  if (c.value === undefined || c.block === undefined) return { agreement: c.agreement, note: c.note, sources: c.sources };
  const surplus = c.value.holdings - c.value.liabilities;
  return {
    solvency: { block: c.block, blockTime: c.value.blockTime, holdings: c.value.holdings, liabilities: c.value.liabilities, surplus, solvent: surplus >= 0n, verifiedAt: Date.now() },
    agreement: c.agreement, note: c.note, sources: c.sources,
  };
}
