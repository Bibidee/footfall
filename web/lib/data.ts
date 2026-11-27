import type { Address, Hash } from "viem";
import type { Footfall } from "../../helper";
import { DEPLOY_BLOCK } from "./config";

export type Program = Awaited<ReturnType<Footfall["getProgram"]>>;
export type MerchantRow = { address: Address; enrolled: boolean; activated: boolean; firstPaidAt: bigint; activatedAt: bigint; firstInvoiceId: bigint; activationInvoiceId: bigint; paidCount: number };
export type InvoiceRow = { id: bigint; merchant: Address; amount: bigint; paid: boolean; payer: Address; paidAt: bigint; createdAt: bigint; refHash: `0x${string}`; paidTx?: Hash; createdTx?: Hash };
export type EventRow = { name: string; tx: Hash; block: bigint; args: Record<string, unknown> };

export type ProgramView = {
  id: bigint;
  program: Program;
  roster: readonly Address[];
  merchants: MerchantRow[];
  escrow: { deposited: bigint; earned: bigint; locked: bigint; claimed: bigint; refunded: bigint; remaining: bigint };
  tiers: [number, number];
  now: bigint;
  events: EventRow[];
  invoices: Map<bigint, InvoiceRow>;
};

/** Rebuilds everything from contract state and events; there is no other source. */
export async function loadProgram(read: Footfall, id: bigint): Promise<ProgramView> {
  const [program, roster, esc, t1, t2, block] = await Promise.all([
    read.getProgram(id), read.getRoster(id), read.escrow(id), read.tierState(id, 1), read.tierState(id, 2),
    read.publicClient.getBlock(),
  ]);
  const merchants = await Promise.all(
    roster.map(async (address) => ({ address, ...(await read.getMerchant(id, address)) }) as MerchantRow),
  );
  const logs = await read.getProgramLogs(id, DEPLOY_BLOCK);
  const events: EventRow[] = logs.map((l) => ({ name: l.eventName as string, tx: l.transactionHash as Hash, block: l.blockNumber as bigint, args: l.args as Record<string, unknown> }));

  const invoices = new Map<bigint, InvoiceRow>();
  const ids = new Set<bigint>();
  for (const e of events) if (e.name === "InvoiceCreated") ids.add(e.args.invoiceId as bigint);
  await Promise.all([...ids].map(async (iid) => {
    const i = await read.getInvoice(id, iid);
    invoices.set(iid, { id: iid, ...i, createdTx: events.find((e) => e.name === "InvoiceCreated" && e.args.invoiceId === iid)?.tx, paidTx: events.find((e) => e.name === "InvoicePaid" && e.args.invoiceId === iid)?.tx });
  }));

  const [d, earned, locked, claimed, refunded, remaining] = esc;
  return { id, program, roster, merchants, escrow: { deposited: d, earned, locked, claimed, refunded, remaining }, tiers: [t1, t2], now: block.timestamp, events, invoices };
}
