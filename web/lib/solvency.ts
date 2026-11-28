import { erc20Abi } from "viem";
import { footfallAbi, type Footfall } from "../../helper";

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
