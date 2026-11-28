import { MoneyStrip } from "@/components/stage/MoneyStrip";
import type { ProgramView } from "@/lib/data";

/** The deposit, divided into what has been paid, what is earned, what is still locked and what came back. */
export function EscrowBar({ v }: { v: ProgramView }) {
  const e = v.escrow;
  return <MoneyStrip money={{ deposited: e.deposited, locked: e.locked, earned: e.earned, paid: e.claimed, returned: e.refunded }} size="md" legend="amounts" />;
}
