"use client";
import { ArrowUpRight } from "lucide-react";
import { Mark } from "@/components/brand/Mark";
import { TierOutput, type TierTone } from "@/components/sequencer/Sequencer";
import { TxButton } from "@/components/tx/TxButton";
import { Button } from "@/components/ui/button";
import { txUrl } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { fmtAmount } from "@/lib/format";
import type { TxState } from "@/lib/tx";

const STATE = ["Locked", "Earned", "Claimed", "Refunded"] as const;
const TONE: TierTone[] = ["locked", "earned", "paid", "refunded"];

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
  /** From "sent but not confirmed": look the transaction up again, or (once the person has checked) allow sending it again. */
  onRecheck?: () => void;
  onSendAgain?: () => void;
};

/** Two tiers as two plates: the amount on the same display the landing page uses, what it needs drawn as pads, and the one action that is valid. */
export function Tiers({ v, tx, wallet, onConnect, onSwitch, onClaim, onRefund, activeTier, onRecheck, onSendAgain }: TierProps) {
  const t = v.program.terms;
  const ended = v.end <= v.chainNow + Math.floor((Date.now() - v.fetchedAt) / 1000);
  const tiers = [
    { n: 1 as const, threshold: t.threshold1, amount: t.amount1, state: v.tiers[0] },
    { n: 2 as const, threshold: t.threshold2, amount: t.amount2, state: v.tiers[1] },
  ];
  const activated = v.program.activatedCount;
  return (
    <ul className="grid gap-5 lg:grid-cols-2">
      {tiers.map((x) => {
        const mine = activeTier === x.n ? tx : ({ phase: "idle" } as TxState);
        return (
          <li key={x.n} className="plate flex min-w-0 flex-col gap-5 rounded-xl p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="heading text-3xl">Tier {x.n}</h3>
              <span className="silk flex items-center gap-2"><span aria-hidden className="led" data-kind={x.state === 2 ? "go" : x.state === 1 ? undefined : "off"} />{STATE[x.state]}</span>
            </div>
            <TierOutput n={x.n} amount={x.amount} tone={TONE[x.state]} />
            <div>
              <div className="flex flex-wrap gap-1.5" role="img" aria-label={`${Math.min(activated, x.threshold)} of ${x.threshold} activated wallets`}>
                {Array.from({ length: x.threshold }, (_, i) => (
                  <Mark key={i} kind={i < activated ? "activated" : "enrolled"} className="m-[3px] h-6 w-[1.125rem]" />
                ))}
              </div>
              <p className="mt-2 text-sm text-mid">
                Needs {x.threshold} activated wallet{x.threshold === 1 ? "" : "s"}, which takes at least {fmtAmount(2n * t.minAmount * BigInt(x.threshold))} in payments to the cohort.
              </p>
            </div>
            <div className="mt-auto">
              {x.state === 1 && (wallet === "ready" ? (
                <TxButton variant="hivis" state={mine} onClick={() => onClaim(x.n)} onRecheck={onRecheck} onSendAgain={onSendAgain}>
                  Claim {fmtAmount(x.amount)} for the builder
                </TxButton>
              ) : (
                <Button variant="hivis" className="w-full" onClick={wallet === "none" ? onConnect : onSwitch}>
                  {wallet === "none" ? `Connect a wallet to claim` : "Switch network to claim"}
                </Button>
              ))}
              {x.state === 0 && ended && (wallet === "ready" ? (
                <TxButton variant="outline" state={mine} onClick={() => onRefund(x.n)} onRecheck={onRecheck} onSendAgain={onSendAgain}>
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
                    Confirmed on-chain. View transaction <ArrowUpRight className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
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
