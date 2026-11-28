import type { Address } from "viem";
import type { ProgramView } from "./data";

/**
 * A programme's recorded history as an ordered list of moments, so that one pure function can draw the programme at any step of
 * its life. The landing page plays the steps over time and scrubs them with the scroll; neither adds anything the chain did not say.
 */
export type ReplayEvent =
  | { kind: "mark"; at: number; wallet: Address; invoiceId: bigint; role: "first" | "activation" | "extra" }
  | { kind: "tier"; at: number; tier: 1 | 2 }
  | { kind: "claim"; at: number; tier: 1 | 2 }
  | { kind: "refund"; at: number; tier: 1 | 2 };

const ORDER: Record<ReplayEvent["kind"], number> = { mark: 0, tier: 1, claim: 2, refund: 3 };

/** The moments of a programme, ascending. Payments come from contract state and events; tiers from the activation times; claims and refunds from their events (or, if history is not loaded, from the state they left behind). */
export function buildReplay(v: ProgramView): ReplayEvent[] {
  const out: ReplayEvent[] = [];
  for (const tl of v.timelines) {
    for (const m of tl.marks) out.push({ kind: "mark", at: m.at, wallet: tl.address, invoiceId: m.invoiceId, role: m.role });
  }
  const timeOf = (name: string, tier: number) => v.events.find((e) => e.name === name && Number(e.args.tier) === tier)?.time;
  for (const n of [1, 2] as const) {
    const state = v.tiers[n - 1];
    const earned = v.tierEarnedAt[n - 1];
    if ((state === 1 || state === 2) && earned !== undefined) out.push({ kind: "tier", at: earned, tier: n });
    if (state === 2) out.push({ kind: "claim", at: Math.max(earned ?? 0, timeOf("Claimed", n) ?? earned ?? v.end), tier: n });
    if (state === 3) out.push({ kind: "refund", at: timeOf("Refunded", n) ?? v.end, tier: n });
  }
  return out.sort((a, b) => a.at - b.at || ORDER[a.kind] - ORDER[b.kind]);
}

export type Money = { deposited: bigint; locked: bigint; earned: bigint; paid: bigint; returned: bigint };

export type ReplayState = {
  /** Moments revealed so far. 0 is the funded programme before any activity; below 0 is a programme that does not exist yet. */
  step: number;
  /** Chain time the replay has reached (the programme start before anything happened). */
  playhead: number;
  /** Invoice ids of the payments revealed so far. */
  shown: ReadonlySet<string>;
  /** Lower-cased addresses with a first payment shown, and with their activating payment shown. */
  paid: ReadonlySet<string>;
  activated: ReadonlySet<string>;
  tierEarned: readonly [boolean, boolean];
  claimed: readonly [boolean, boolean];
  refunded: readonly [boolean, boolean];
  money: Money;
};

/** The programme as it stood after `step` moments. At the last step the money is the contract's own figures. */
export function stateAt(v: ProgramView, events: readonly ReplayEvent[], step: number): ReplayState {
  const s = Math.max(-1, Math.min(step, events.length));
  const shown = new Set<string>();
  const paid = new Set<string>();
  const activated = new Set<string>();
  const tierEarned: [boolean, boolean] = [false, false];
  const claimed: [boolean, boolean] = [false, false];
  const refunded: [boolean, boolean] = [false, false];
  let playhead = v.start;
  for (let i = 0; i < s; i++) {
    const e = events[i];
    playhead = e.at;
    if (e.kind === "mark") {
      shown.add(e.invoiceId.toString());
      if (e.role === "first") paid.add(e.wallet.toLowerCase());
      if (e.role === "activation") { paid.add(e.wallet.toLowerCase()); activated.add(e.wallet.toLowerCase()); }
    } else if (e.kind === "tier") tierEarned[e.tier - 1] = true;
    else if (e.kind === "claim") claimed[e.tier - 1] = true;
    else refunded[e.tier - 1] = true;
  }
  const complete = s >= events.length;
  if (complete && v.chainNow >= v.end) playhead = v.end;

  const e = v.escrow;
  let money: Money;
  if (s < 0) money = { deposited: 0n, locked: 0n, earned: 0n, paid: 0n, returned: 0n };
  else if (complete) money = { deposited: e.deposited, locked: e.locked, earned: e.earned, paid: e.claimed, returned: e.refunded };
  else {
    const amt = [v.program.terms.amount1, v.program.terms.amount2] as const;
    let earned = 0n, paidSoFar = 0n, returned = 0n;
    for (let i = 0; i < 2; i++) {
      if (refunded[i]) returned += amt[i];
      else if (claimed[i]) paidSoFar += amt[i];
      else if (tierEarned[i]) earned += amt[i];
    }
    const locked = e.deposited - earned - paidSoFar - returned;
    money = { deposited: e.deposited, locked: locked > 0n ? locked : 0n, earned, paid: paidSoFar, returned };
  }
  return { step: s, playhead, shown, paid, activated, tierEarned, claimed, refunded, money };
}

/**
 * Milliseconds to wait before each moment is revealed. Moments pause long enough to be read; quiet stretches between them
 * are fast-forwarded (the gap counts logarithmically), so a fifteen minute programme plays in about eight seconds.
 */
export function scheduleMs(v: ProgramView, events: readonly ReplayEvent[]): number[] {
  const out: number[] = [];
  let prev = v.start;
  for (const e of events) {
    const gap = Math.max(0, e.at - prev);
    const base = e.kind === "mark" ? 600 : e.kind === "tier" ? 900 : 760;
    out.push(Math.round(base + Math.min(1400, 260 * Math.log10(1 + gap))));
    prev = Math.max(prev, e.at);
  }
  return out;
}
