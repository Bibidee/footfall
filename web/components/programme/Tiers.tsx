"use client";
import { ArrowUpRight } from "lucide-react";
import { Mark } from "@/components/brand/Mark";
import { TxButton } from "@/components/tx/TxButton";
import { Button } from "@/components/ui/button";
import { TOKEN_SYMBOL, txUrl } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtToken, fmtAmount } from "@/lib/format";
import type { TxState } from "@/lib/tx";

const STATE = ["Locked", "Earned", "Claimed", "Refunded"] as const;

type TierProps = {
  v: ProgramView;
  tx: TxState;
  /** "none": no wallet connected; "wrong": connected on another network; "ready": can send. */
  wallet: "none" | "wrong" | "ready";
  onConnect: () => void;
  onSwitch: () => void;
  onClaim: (tier: 1 | 2) => void;
  onRefund: (tier: 1 | 2) => void;
  /** Which tier the shared transaction state belongs to. */
  activeTier?: 1 | 2;
};

/** Two tiers as two ruled rows: requirement drawn as squares, reward, state, and the one action that is valid. */
export function Tiers({ v, tx, wallet, onConnect, onSwitch, onClaim, onRefund, activeTier }: TierProps) {
  const t = v.program.terms;
  const ended = v.end <= v.chainNow + Math.floor((Date.now() - v.fetchedAt) / 1000);
  const tiers = [
    { n: 1 as const, threshold: t.threshold1, amount: t.amount1, state: v.tiers[0] },
    { n: 2 as const, threshold: t.threshold2, amount: t.amount2, state: v.tiers[1] },
  ];
  const activated = v.program.activatedCount;
  return (
    <ul className="border-y border-ink">
      {tiers.map((x) => {
        const mine = activeTier === x.n ? tx : ({ phase: "idle" } as TxState);
        return (
          <li key={x.n} className="grid gap-4 border-b border-rule py-5 last:border-b-0 md:grid-cols-[8rem_1fr] md:gap-x-6 lg:grid-cols-[8rem_1fr_9rem_14rem] lg:items-center">
            <div>
              <h3 className="heading text-3xl">Tier {x.n}</h3>
              <p className="text-sm text-mid">{STATE[x.state]}</p>
            </div>
            <div>
              <div className="flex flex-wrap gap-1.5" role="img" aria-label={`${Math.min(activated, x.threshold)} of ${x.threshold} activated wallets`}>
                {Array.from({ length: x.threshold }, (_, i) => (
                  <Mark key={i} kind={i < activated ? "activated" : "enrolled"} className={i < activated ? "mx-[3px] my-[3px]" : "m-[3px]"} />
                ))}
              </div>
              <p className="mt-2 text-sm text-mid">
                Needs {x.threshold} activated wallet{x.threshold === 1 ? "" : "s"}. Cheapest way to force it: {fmtAmount(2n * t.minAmount * BigInt(x.threshold))} paid to the merchants.
              </p>
            </div>
            <div className="heading text-4xl tnum">
              {fmtToken(x.amount)} <span className="font-sans text-sm font-normal text-mid">{TOKEN_SYMBOL}</span>
            </div>
            <div>
              {x.state === 1 && (wallet === "ready" ? (
                <TxButton variant="hivis" state={mine} onClick={() => onClaim(x.n)}>
                  Claim {fmtAmount(x.amount)} for the builder
                </TxButton>
              ) : (
                <Button variant="hivis" className="w-full" onClick={wallet === "none" ? onConnect : onSwitch}>
                  {wallet === "none" ? `Connect a wallet to claim` : "Switch network to claim"}
                </Button>
              ))}
              {x.state === 0 && ended && (wallet === "ready" ? (
                <TxButton variant="outline" state={mine} onClick={() => onRefund(x.n)}>
                  Refund to funder
                </TxButton>
              ) : (
                <Button variant="outline" className="w-full" onClick={wallet === "none" ? onConnect : onSwitch}>
                  {wallet === "none" ? "Connect a wallet to refund" : "Switch network to refund"}
                </Button>
              ))}
              {x.state === 0 && !ended && <p className="text-sm text-mid">Refundable to the funder after the programme ends.</p>}
              {x.state === 2 && <p className="text-sm">Paid to the builder.</p>}
              {x.state === 3 && <p className="text-sm">Returned to the funder.</p>}
              {/* The button that carried this message is gone once the state changes, so the receipt stays here. */}
              {(x.state === 2 || x.state === 3) && mine.phase === "confirmed" && mine.hash && (
                <p aria-live="polite" className="mt-1 text-sm">
                  <a className="link" href={txUrl(mine.hash)} target="_blank" rel="noreferrer">
                    Recorded on-chain. View transaction <ArrowUpRight className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
                  </a>
                </p>
              )}
              {wallet !== "ready" && (x.state === 1 || (x.state === 0 && ended)) && (
                <p className="mt-2 text-xs text-mid">Anyone can trigger this. The money can only go to the fixed {x.state === 1 ? "builder" : "funder"} address.</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
