"use client";
import { Tiers } from "@/components/programme/Tiers";
import type { ProgramView } from "@/lib/data";
import { fmtAmount, fmtStamp } from "@/lib/format";
import type { TxState } from "@/lib/tx";

const STATE = ["Not earned", "Earned, waiting to be claimed", "Claimed by the builder", "Refunded to the funder"] as const;

/** Both reward tiers: what they need, whether they are earned, when, and the one action that is valid. */
export function MilestonesTab({ v, tx, wallet, onConnect, onSwitch, activeTier, onClaim, onRefund, onRecheck, onSendAgain }: {
  v: ProgramView; tx: TxState; wallet: "none" | "wrong" | "ready"; onConnect: () => void; onSwitch: () => void; activeTier?: 1 | 2; onClaim: (t: 1 | 2) => void; onRefund: (t: 1 | 2) => void; onRecheck?: () => void; onSendAgain?: () => void;
}) {
  const t = v.program.terms;
  const activated = v.program.activatedCount;
  const rows = [
    { n: 1 as const, threshold: t.threshold1, reward: t.amount1, state: v.tiers[0], at: v.tierEarnedAt[0] },
    { n: 2 as const, threshold: t.threshold2, reward: t.amount2, state: v.tiers[1], at: v.tierEarnedAt[1] },
  ];
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="m-tiers" className="flex flex-col gap-4">
        <h2 id="m-tiers" className="sr-only">Reward tiers</h2>
        <Tiers v={v} tx={tx} wallet={wallet} onConnect={onConnect} onSwitch={onSwitch} activeTier={activeTier} onClaim={onClaim} onRefund={onRefund} onRecheck={onRecheck} onSendAgain={onSendAgain} />
      </section>

      <section aria-labelledby="m-req" className="flex flex-col gap-4">
        <div>
          <h2 id="m-req" className="heading text-3xl md:text-4xl">Requirements and state</h2>
          <p className="mt-2 max-w-[68ch] text-sm text-mid">Rewards add up: when tier 2 is earned, tier 1 is earned too. A tier is earned the moment enough wallets have activated, and the contract records it then.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm" data-milestones>
            <caption className="sr-only">The two reward tiers of this programme</caption>
            <thead><tr className="silk border-b border-rule"><th scope="col" className="py-2.5 pr-4 font-semibold">Tier</th><th scope="col" className="py-2.5 pr-4 font-semibold">Needs</th><th scope="col" className="py-2.5 pr-4 font-semibold">Progress</th><th scope="col" className="py-2.5 pr-4 font-semibold">Reward</th><th scope="col" className="py-2.5 pr-4 font-semibold">State</th><th scope="col" className="py-2.5 font-semibold">Earned at</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.n} className="border-b border-rule align-top" data-tier-row={r.n}>
                  <th scope="row" className="py-3 pr-4 font-semibold">Tier {r.n}</th>
                  <td className="tnum py-3 pr-4">{r.threshold} activated wallets</td>
                  <td className="tnum py-3 pr-4">{Math.min(activated, r.threshold)} of {r.threshold}</td>
                  <td className="tnum py-3 pr-4">{fmtAmount(r.reward)}</td>
                  <td className="py-3 pr-4">{STATE[r.state]}</td>
                  <td className="py-3">{r.at ? fmtStamp(r.at) : r.state === 0 ? "Not yet" : "Not recorded"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-mid">The least gross payment volume behind a tier is 2 × {fmtAmount(t.minAmount)} × its wallet count: {fmtAmount(2n * t.minAmount * BigInt(t.threshold1))} for tier 1 and {fmtAmount(2n * t.minAmount * BigInt(t.threshold2))} for tier 2. The Integrity tab sets each reward against those volumes.</p>
      </section>
    </div>
  );
}
