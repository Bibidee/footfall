import { TOKEN_SYMBOL } from "@/lib/config";
import { fmtToken, fmtAmount } from "@/lib/format";

/**
 * Section 9.4 of the spec as a picture: what the tier pays against the least it costs to force it.
 * Forcing tier k means paying enrolled merchants 2 x minimum x threshold; that money goes to the merchants.
 */
export function EconomicCheck({ tier, reward, cost }: { tier: 1 | 2; reward?: bigint; cost: bigint }) {
  if (reward === undefined || reward === 0n || cost === 0n) return null;
  const max = Number(reward > cost ? reward : cost);
  const profitable = reward > cost;
  const ratio = Number(reward) / Number(cost);
  return (
    <div className="flex flex-col gap-2" aria-label={`Tier ${tier} economic check`}>
      <div className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-x-3 gap-y-1.5 text-sm">
        <span className="text-mid">Pays the builder</span>
        <span className="h-3 border border-ink bg-ink" style={{ width: `${(Number(reward) / max) * 100}%` }} />
        <span className="tnum text-right">{fmtAmount(reward)}</span>
        <span className="text-mid">Cost to force it</span>
        <span className="hatch h-3 border border-ink bg-paper" style={{ width: `${(Number(cost) / max) * 100}%` }} />
        <span className="tnum text-right">{fmtAmount(cost)}</span>
      </div>
      <p className={profitable ? "border border-ink bg-paper px-3 py-2 text-sm" : "text-sm text-mid"}>
        {profitable
          ? <><b>The reward is {ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)} times the cost of forcing it.</b> A builder who pays enrolled merchants itself would profit. Raise the minimum, or accept this knowingly. It is a deterrent you set, not a guarantee.</>
          : <>Forcing this tier costs more than it pays, which deters a builder from paying the cohort itself. It is a deterrent you set, not a guarantee.</>}
      </p>
    </div>
  );
}
