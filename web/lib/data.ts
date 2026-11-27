import type { Address, Hash } from "viem";
import type { Footfall } from "../../helper";
import { DEPLOY_BLOCK } from "./config";

export type Program = Awaited<ReturnType<Footfall["getProgram"]>>;
export type MerchantRow = {
  address: Address; enrolled: boolean; activated: boolean;
  firstPaidAt: bigint; activatedAt: bigint; firstInvoiceId: bigint; activationInvoiceId: bigint; paidCount: number;
};
export type InvoiceRow = {
  id: bigint; merchant: Address; amount: bigint; paid: boolean; payer: Address; paidAt: bigint; createdAt: bigint;
  refHash: `0x${string}`; paidTx?: Hash; createdTx?: Hash;
};
export type EventRow = { name: string; tx: Hash; block: bigint; time?: number; args: Record<string, unknown> };

/** One payment on a merchant's row. `role` says what it did for the policy, taken from contract state. */
export type PaymentMark = {
  invoiceId: bigint; at: number; amount: bigint; payer: Address; tx?: Hash;
  role: "first" | "activation" | "extra";
};
export type Timeline = {
  address: Address;
  activated: boolean;
  firstPaidAt?: number;
  activatedAt?: number;
  repeatEligibleAt?: number;
  marks: PaymentMark[];
};

export type TierIndex = 0 | 1;
export type ProgramView = {
  id: bigint;
  program: Program;
  roster: readonly Address[];
  merchants: MerchantRow[];
  escrow: { deposited: bigint; earned: bigint; locked: bigint; claimed: bigint; refunded: bigint; remaining: bigint };
  tiers: [number, number];
  start: number;
  end: number;
  minGap: number;
  /** Latest block timestamp at read time, and the wall clock when it was read (to keep "now" moving). */
  chainNow: number;
  fetchedAt: number;
  timelines: Timeline[];
  /** When each tier was earned: the activation time of the Nth activated merchant (derived from contract state). */
  tierEarnedAt: [number | undefined, number | undefined];
  events: EventRow[];
  invoices: Map<bigint, InvoiceRow>;
  /** A programme with a repeat interval under 24 hours is a rehearsal and must not be presented as traction. */
  rehearsal: boolean;
};

const MAX_BLOCK_LOOKUPS = 80;

/** Rebuilds everything from contract state and events; there is no other source. */
export async function loadProgram(read: Footfall, id: bigint): Promise<ProgramView> {
  const [program, roster, esc, t1, t2, block] = await Promise.all([
    read.getProgram(id), read.getRoster(id), read.escrow(id), read.tierState(id, 1), read.tierState(id, 2),
    read.publicClient.getBlock(),
  ]);
  const [merchants, logs] = await Promise.all([
    Promise.all(roster.map(async (address) => ({ address, ...(await read.getMerchant(id, address)) }) as MerchantRow)),
    read.getProgramLogs(id, DEPLOY_BLOCK),
  ]);
  const events: EventRow[] = logs.map((l) => ({
    name: l.eventName as string, tx: l.transactionHash as Hash, block: l.blockNumber as bigint, args: l.args as Record<string, unknown>,
  }));

  const ids = new Set<bigint>();
  for (const e of events) if (e.name === "InvoiceCreated") ids.add(e.args.invoiceId as bigint);
  const invoices = new Map<bigint, InvoiceRow>();
  const blocks = [...new Set(events.map((e) => e.block))].slice(-MAX_BLOCK_LOOKUPS);
  const [, stamps] = await Promise.all([
    Promise.all([...ids].map(async (iid) => {
      const i = await read.getInvoice(id, iid);
      invoices.set(iid, {
        id: iid, ...i,
        createdTx: events.find((e) => e.name === "InvoiceCreated" && e.args.invoiceId === iid)?.tx,
        paidTx: events.find((e) => e.name === "InvoicePaid" && e.args.invoiceId === iid)?.tx,
      });
    })),
    Promise.all(blocks.map(async (b) => [b, Number((await read.publicClient.getBlock({ blockNumber: b })).timestamp)] as const)),
  ]);
  const stampOf = new Map(stamps);
  for (const e of events) e.time = stampOf.get(e.block);

  const minGap = Number(program.terms.minGap);
  const timelines: Timeline[] = merchants.map((m) => {
    const marks: PaymentMark[] = [...invoices.values()]
      .filter((i) => i.paid && i.merchant.toLowerCase() === m.address.toLowerCase())
      .sort((a, b) => Number(a.paidAt - b.paidAt) || Number(a.id - b.id))
      .map((i) => ({
        invoiceId: i.id, at: Number(i.paidAt), amount: i.amount, payer: i.payer, tx: i.paidTx,
        role: i.id === m.firstInvoiceId ? "first" : i.id === m.activationInvoiceId && m.activated ? "activation" : "extra",
      }));
    const first = m.firstPaidAt > 0n ? Number(m.firstPaidAt) : undefined;
    return {
      address: m.address,
      activated: m.activated,
      firstPaidAt: first,
      activatedAt: m.activated ? Number(m.activatedAt) : undefined,
      repeatEligibleAt: first !== undefined ? first + minGap : undefined,
      marks,
    };
  });

  const activations = timelines.filter((t) => t.activatedAt !== undefined).map((t) => t.activatedAt as number).sort((a, b) => a - b);
  const earnedAt = (threshold: number) => (activations.length >= threshold ? activations[threshold - 1] : undefined);

  return {
    id, program, roster, merchants,
    escrow: { deposited: esc[0], earned: esc[1], locked: esc[2], claimed: esc[3], refunded: esc[4], remaining: esc[5] },
    tiers: [t1, t2],
    start: Number(program.terms.start), end: Number(program.terms.end), minGap,
    chainNow: Number(block.timestamp), fetchedAt: Date.now(),
    timelines,
    tierEarnedAt: [earnedAt(program.terms.threshold1), earnedAt(program.terms.threshold2)],
    events, invoices,
    rehearsal: minGap < 86400,
  };
}

/** Current chain time estimate: the last block time plus the wall-clock time elapsed since it was read. */
export const chainNowOf = (v: ProgramView, wallNow = Date.now()) => v.chainNow + Math.max(0, Math.floor((wallNow - v.fetchedAt) / 1000));
