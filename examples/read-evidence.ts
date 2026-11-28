/**
 * Read a Footfall programme from a node and print its terms, its money and every enrolled merchant's activation record.
 *
 * No wallet, no private key, no API key and no server of ours: everything below is `eth_call` against the contract. It is what a
 * reviewer, a funder's own tooling or a dApp's status page would do. It uses the helper in `../helper` and nothing else from this repository.
 *
 *   # QIE mainnet (read-only), programme 3
 *   npx ts-node examples/read-evidence.ts --programme 3
 *
 *   # any other chain or deployment
 *   npx ts-node examples/read-evidence.ts --programme 1 --rpc http://127.0.0.1:8545 --chain 31337 --contract 0x... --token 0x...
 *
 *   # also find the transaction behind each payment: give a block at or before the programme was created
 *   npx ts-node examples/read-evidence.ts --programme 3 --from-block 12300000
 *
 * Token quantities are printed as decimal strings of base units (`"10000"` is 0.01 for a 6-decimal token) so nothing is rounded.
 */
import { createPublicClient, defineChain, formatUnits, http, type Address, type Hash, type PublicClient } from "viem";
import { Footfall, TierState, explainError } from "../helper";
import { qieMainnet } from "../helper/chain";
import deployment from "../deployments/qie-1990.json";

const TIER_NAME: Record<number, string> = { [TierState.UNMET]: "unmet", [TierState.EARNED]: "earned", [TierState.CLAIMED]: "claimed", [TierState.REFUNDED]: "refunded" };
const iso = (sec: bigint | number) => new Date(Number(sec) * 1000).toISOString();

export type PaymentEvidence = { invoiceId: string; amount: string; payer: Address; paidAtUnix: number; paidAtIso: string; tx?: Hash };
export type MerchantEvidence = {
  wallet: Address;
  status: "activated" | "paid once" | "no payment yet";
  paymentsCounted: number;
  /** The first qualifying payment and, if the wallet activated, the payment that activated it. */
  first?: PaymentEvidence;
  activating?: PaymentEvidence;
  /** Seconds the programme required between the two, and seconds that actually passed. */
  requiredIntervalSeconds: number;
  actualIntervalSeconds?: number;
};
export type Evidence = Awaited<ReturnType<typeof readEvidence>>;

/**
 * Everything is read from one contract at the node's latest block. `fromBlock`, when given, is where to start looking for the
 * `InvoicePaid` log of each qualifying payment (the transaction hash is in the log, not in contract state).
 */
export async function readEvidence(client: PublicClient, contract: Address, programId: bigint, opts: { fromBlock?: bigint } = {}) {
  const footfall = new Footfall(contract, client);
  const [prog, roster, esc, tier1, tier2, block] = await Promise.all([
    footfall.getProgram(programId), footfall.getRoster(programId), footfall.escrow(programId),
    footfall.tierState(programId, 1), footfall.tierState(programId, 2), client.getBlock(),
  ]);

  // `escrow` has six separate outputs, so viem returns them as an array, in the order the contract declares them.
  const escrow = { deposited: esc[0], earned: esc[1], locked: esc[2], claimed: esc[3], refunded: esc[4], remaining: esc[5] };

  const payment = async (invoiceId: bigint): Promise<PaymentEvidence> => {
    const inv = await footfall.getInvoice(programId, invoiceId);
    const log = opts.fromBlock === undefined ? undefined : await footfall.findInvoicePaid(programId, invoiceId, opts.fromBlock);
    return { invoiceId: invoiceId.toString(), amount: inv.amount.toString(), payer: inv.payer, paidAtUnix: Number(inv.paidAt), paidAtIso: iso(inv.paidAt), tx: log?.transactionHash };
  };

  const merchants: MerchantEvidence[] = [];
  for (const wallet of roster) {
    const m = await footfall.getMerchant(programId, wallet);
    const first = m.firstPaidAt > 0n ? await payment(m.firstInvoiceId) : undefined;
    const activating = m.activated ? await payment(m.activationInvoiceId) : undefined;
    merchants.push({
      wallet,
      status: m.activated ? "activated" : first ? "paid once" : "no payment yet",
      paymentsCounted: Number(m.paidCount),
      first, activating,
      requiredIntervalSeconds: Number(prog.terms.minGap),
      actualIntervalSeconds: first && activating ? activating.paidAtUnix - first.paidAtUnix : undefined,
    });
  }

  return {
    programmeId: programId.toString(),
    contract,
    readAtBlock: block.number.toString(),
    chainTimeUnix: Number(block.timestamp),
    chainTimeIso: iso(block.timestamp),
    funder: prog.terms.funder,
    beneficiary: prog.terms.beneficiary,
    window: { startIso: iso(prog.terms.start), endIso: iso(prog.terms.end), endedAtReadTime: block.timestamp >= prog.terms.end },
    rule: { minAmount: prog.terms.minAmount.toString(), minGapSeconds: Number(prog.terms.minGap) },
    tiers: [
      { tier: 1, wallets: prog.terms.threshold1, amount: prog.terms.amount1.toString(), state: TIER_NAME[tier1] },
      { tier: 2, wallets: prog.terms.threshold2, amount: prog.terms.amount2.toString(), state: TIER_NAME[tier2] },
    ],
    policyHash: prog.policyHash,
    rosterSize: prog.rosterSize,
    activated: prog.activatedCount,
    escrow: {
      deposited: escrow.deposited.toString(), earnedAndUnclaimed: escrow.earned.toString(), lockedForUnearnedTiers: escrow.locked.toString(),
      claimed: escrow.claimed.toString(), refunded: escrow.refunded.toString(), remaining: escrow.remaining.toString(),
    },
    merchants,
  };
}

// ----------------------------------------------------------------------------------------------------------------- command line

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const id = arg("programme");
  if (!id || !/^\d+$/.test(id)) { console.error("usage: read-evidence.ts --programme <number> [--rpc url] [--chain id] [--contract 0x…] [--from-block n]"); process.exit(2); }
  const rpc = arg("rpc");
  const chainId = arg("chain");
  const chain = chainId && Number(chainId) !== qieMainnet.id
    ? defineChain({ id: Number(chainId), name: `chain ${chainId}`, nativeCurrency: { name: "native", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc ?? "http://127.0.0.1:8545"] } } })
    : qieMainnet;
  const client = createPublicClient({ chain, transport: http(rpc) });
  const contract = (arg("contract") ?? deployment.address) as Address;
  const fromBlock = arg("from-block") ? BigInt(arg("from-block")!) : undefined;

  try {
    const ev = await readEvidence(client, contract, BigInt(id), { fromBlock });
    console.log(JSON.stringify(ev, null, 2));
    const decimals = 6; // QUSDC; read `decimals()` from the token for any other
    console.error(`\nProgramme ${ev.programmeId}: ${ev.activated} of ${ev.rosterSize} wallets activated; tier 1 ${ev.tiers[0].state}, tier 2 ${ev.tiers[1].state}; committed ${formatUnits(BigInt(ev.escrow.deposited), decimals)} (token units, assuming ${decimals} decimals).`);
  } catch (e) {
    // The helper turns the contract's custom errors into sentences; an unreachable node is reported as it is.
    console.error(`could not read programme ${id}: ${explainError(e)}`);
    process.exit(1);
  }
}

if (require.main === module) void main();
