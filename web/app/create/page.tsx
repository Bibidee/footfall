"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { isAddress, type Address } from "viem";
import { EconomicCheck } from "@/components/programme/EconomicCheck";
import { PolicySentence } from "@/components/programme/PolicySentence";
import { TxButton } from "@/components/tx/TxButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Note } from "@/components/ui/states";
import { Textarea } from "@/components/ui/textarea";
import { TOKEN_SYMBOL, chain } from "@/lib/config";
import { fmtDuration, fmtToken, parseToken, short, fmtAmount } from "@/lib/format";
import { useChainClock } from "@/lib/clock";
import { useTokenAccount } from "@/lib/token";
import { useTx } from "@/lib/tx";
import { useWallet } from "@/lib/wallet";

const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const UNIT = { minutes: 60, hours: 3600, days: 86400 } as const;
type Unit = keyof typeof UNIT;
/** A whole number typed by a person, or NaN. "2.5", "-1", "1e3" and " " are not whole numbers; nine digits keeps it inside a uint32. */
const wholeNumber = (s: string) => (/^\d{1,9}$/.test(s.trim()) ? Number(s.trim()) : NaN);

type Line = { n: number; value: string; problem?: string };
function parseRoster(text: string, exclude: (string | undefined)[]): { lines: Line[]; valid: Address[] } {
  const lines: Line[] = [];
  const seen = new Map<string, number>();
  text.split(/\r?\n/).forEach((raw, i) => {
    for (const value of raw.split(/[\s,;]+/).filter(Boolean)) {
      const key = value.toLowerCase();
      let problem: string | undefined;
      if (!isAddress(value)) problem = "is not a valid address";
      else if (exclude.some((x) => x && x.toLowerCase() === key)) problem = "is the funder or the builder, who cannot be enrolled";
      else if (seen.has(key)) problem = `repeats line ${seen.get(key)}`;
      else seen.set(key, i + 1);
      lines.push({ n: i + 1, value, problem });
    }
  });
  return { lines, valid: lines.filter((l) => !l.problem).map((l) => l.value as Address) };
}

export default function Create() {
  const w = useWallet();
  const token = useTokenAccount();
  const chainNow = useChainClock();
  const [builder, setBuilder] = useState("");
  const [rosterText, setRosterText] = useState("");
  const [minAmt, setMinAmt] = useState("0.5");
  // Empty until mounted: server and client render the same HTML, then defaults are set from chain time.
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [gapN, setGapN] = useState("24");
  const [gapUnit, setGapUnit] = useState<Unit>("hours");
  const [t1, setT1] = useState("2"); const [a1, setA1] = useState("5");
  const [t2, setT2] = useState("4"); const [a2, setA2] = useState("20");
  const [consent, setConsent] = useState(false);
  const approveTx = useTx();
  const createTx = useTx();
  const [created, setCreated] = useState<{ id: bigint; hash: string; policyHash: string }>();
  // What the person has just approved. The allowance read back from the chain lags a block, so this bridges the gap; it only
  // counts for amounts up to what was approved, so raising a reward after approving asks for a new approval.
  const [approvedFor, setApprovedFor] = useState<bigint>();

  useEffect(() => {
    // Defaults come from chain time (the contract compares against block.timestamp), refreshed once the block is read.
    const t = setTimeout(() => {
      setStart((s) => s || toLocal(new Date(chainNow())));
      setEnd((e) => e || toLocal(new Date(chainNow() + 7 * 86400000)));
    }, 400);
    return () => clearTimeout(t);
  }, [chainNow]);

  // Warn before leaving a half-filled form (nothing is saved anywhere).
  const dirty = !created && (builder !== "" || rosterText !== "");
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const v = useMemo(() => {
    const { lines, valid } = parseRoster(rosterText, [builder, w.account]);
    const min = parseToken(minAmt), r1 = parseToken(a1), r2 = parseToken(a2);
    const th1 = wholeNumber(t1), th2 = wholeNumber(t2);
    const s = Math.floor(new Date(start).getTime() / 1000), e = Math.floor(new Date(end).getTime() / 1000);
    const gap = Number(gapN) * UNIT[gapUnit];
    const problems = lines.filter((l) => l.problem);
    const errs: string[] = [];
    if (!isAddress(builder)) errs.push("Enter the builder's wallet address.");
    else if (w.account && builder.toLowerCase() === w.account.toLowerCase()) errs.push("The builder cannot be the funder.");
    if (problems.length) errs.push(`Fix ${problems.length} roster line${problems.length > 1 ? "s" : ""}.`);
    if (valid.length < 3 || valid.length > 50) errs.push("The roster needs 3 to 50 valid wallets.");
    if (!min || min === 0n) errs.push("Enter a positive minimum per invoice.");
    if (!Number.isFinite(s) || !Number.isFinite(e) || !(e > s) || e * 1000 <= chainNow()) errs.push("The end must be after the start, and in the future.");
    if (!(gap > 0) || gap >= e - s) errs.push("The repeat interval must be positive and shorter than the window.");
    else if (!Number.isInteger(gap)) errs.push("The repeat interval must be a whole number of seconds (for example 90 minutes, not 1.3333 hours).");
    if (!r1 || !r2 || r1 === 0n || r2 === 0n) errs.push("Both rewards must be positive.");
    if (!Number.isInteger(th1) || !Number.isInteger(th2)) errs.push("Tier thresholds must be whole numbers.");
    else if (!(th1 >= 1 && th1 < th2 && th2 <= valid.length)) errs.push("Tier thresholds must rise and stay within the roster size.");
    const cost = (th: number) => (min && Number.isInteger(th) && th > 0 ? 2n * min * BigInt(th) : 0n);
    return { lines, problems, roster: valid, min, r1, r2, th1, th2, s, e, gap, errs, cost1: cost(th1), cost2: cost(th2) };
  }, [builder, rosterText, minAmt, start, end, gapN, gapUnit, t1, a1, t2, a2, w.account, chainNow]);

  const total = (v.r1 ?? 0n) + (v.r2 ?? 0n);
  const rehearsal = v.gap > 0 && v.gap < 86400;
  const allowanceOk = token.allowance !== undefined && token.allowance >= total && total > 0n;
  const approved = allowanceOk || (approvedFor !== undefined && total > 0n && approvedFor >= total);
  const lacksFunds = token.balance !== undefined && total > 0n && token.balance < total;
  const connected = !!w.write && !w.wrongChain;
  const ready = v.errs.length === 0 && consent && connected && !lacksFunds;

  function preset(kind: "rehearsal" | "pilot") {
    const now = chainNow();
    if (kind === "rehearsal") {
      setStart(toLocal(new Date(now))); setEnd(toLocal(new Date(now + 30 * 60000)));
      setGapN("2"); setGapUnit("minutes"); setMinAmt("0.01"); setT1("2"); setA1("0.2"); setT2("3"); setA2("0.3");
    } else {
      setStart(toLocal(new Date(now))); setEnd(toLocal(new Date(now + 7 * 86400000)));
      setGapN("24"); setGapUnit("hours"); setMinAmt("0.5"); setT1("2"); setA1("5"); setT2("4"); setA2("20");
    }
  }

  async function approve() {
    if (!w.write || !w.account) return;
    const amount = total;
    const ok = await approveTx.run("Approval", (onHash) => w.write!.ensureAllowance(w.account!, amount, { onHash }).then(() => true));
    if (ok) { setApprovedFor(amount); token.refresh(); }
  }
  async function create() {
    if (!w.write || !v.r1 || !v.r2 || !v.min) return;
    const r = await createTx.run("Programme created", (onHash) =>
      w.write!.createProgram(
        { beneficiary: builder as Address, start: BigInt(v.s), end: BigInt(v.e), minGap: BigInt(v.gap), minAmount: v.min! },
        v.roster,
        [{ threshold: v.th1, amount: v.r1! }, { threshold: v.th2, amount: v.r2! }],
        { onHash },
      ));
    if (r) setCreated({ id: r.programId, hash: r.hash, policyHash: r.policyHash });
  }

  const builderInvalid = builder !== "" && !isAddress(builder);
  const field = "flex flex-col gap-2";

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <h1 className="display text-[clamp(3rem,9vw,6.5rem)]">Create a programme.</h1>
        <p className="max-w-[62ch] text-lg">
          Fix the cohort and the outcome before any activity. The whole grant is deposited when you create the programme, and the terms cannot change afterwards.
        </p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-14">
        <div className="flex flex-col gap-12">
          <section aria-labelledby="s-builder" className="flex flex-col gap-4">
            <h2 id="s-builder" className="heading text-3xl">Builder</h2>
            <div className={field}>
              <Label htmlFor="builder">Builder address</Label>
              <Input id="builder" name="builder" className="font-mono text-[0.8125rem]" placeholder="0x…" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={builder}
                onChange={(e) => setBuilder(e.target.value.trim())} aria-invalid={builderInvalid} aria-describedby="builder-help" />
              <p id="builder-help" className={builderInvalid ? "text-sm text-alarm" : "text-sm text-mid"}>
                {builderInvalid ? "That is not a valid address." : "Earned tiers are paid here. The builder cannot add merchants or create invoices."}
              </p>
            </div>
          </section>

          <section aria-labelledby="s-cohort" className="flex flex-col gap-4">
            <h2 id="s-cohort" className="heading text-3xl">Cohort</h2>
            <div className={field}>
              <Label htmlFor="roster">Enrolled merchant wallets</Label>
              <Textarea id="roster" name="roster" className="min-h-40 font-mono text-[0.8125rem]" placeholder={"0x…\n0x…\n0x…"} spellCheck={false} autoComplete="off" autoCapitalize="none" autoCorrect="off"
                value={rosterText} onChange={(e) => setRosterText(e.target.value)} aria-describedby="roster-help" aria-invalid={v.problems.length > 0} />
              <p id="roster-help" className="text-sm text-mid" aria-live="polite">
                {v.lines.length === 0 ? "Paste 3 to 50 addresses, one per line. Each merchant must have agreed to a public roster."
                  : <>{v.roster.length} valid of {v.lines.length} entered.</>}
              </p>
              {v.problems.length > 0 && (
                <ul className="flex flex-col gap-1 text-sm text-alarm" role="alert">
                  {v.problems.slice(0, 8).map((p, i) => <li key={i}>Line {p.n}: <span className="font-mono text-xs">{short(p.value)}</span> {p.problem}.</li>)}
                  {v.problems.length > 8 && <li>and {v.problems.length - 8} more.</li>}
                </ul>
              )}
            </div>
          </section>

          <section aria-labelledby="s-window" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="s-window" className="heading text-3xl">Window and interval</h2>
              <div className="flex gap-2">
                <Button variant="quiet" size="sm" onClick={() => preset("pilot")}>Fill a 7-day pilot</Button>
                <Button variant="quiet" size="sm" onClick={() => preset("rehearsal")}>Fill a 30-minute rehearsal</Button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className={field}><Label htmlFor="start">Start</Label><Input id="start" name="start" autoComplete="off" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
              <div className={field}><Label htmlFor="end">End (also the invoice expiry)</Label><Input id="end" name="end" autoComplete="off" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
              <div className={field}>
                <Label htmlFor="gap">Repeat interval</Label>
                <div className="flex gap-2">
                  <Input id="gap" name="interval" autoComplete="off" inputMode="numeric" value={gapN} onChange={(e) => setGapN(e.target.value)} className="tnum" />
                  <select name="interval-unit" aria-label="Interval unit" value={gapUnit} onChange={(e) => setGapUnit(e.target.value as Unit)}
                    className="select h-11 w-36 rounded-sm border border-input bg-sunk pl-3 text-ink focus-visible:border-ink focus-visible:bg-paper md:h-10">
                    <option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option>
                  </select>
                </div>
                <p className="text-sm text-mid">A second payment counts only this long after the first.</p>
              </div>
              <div className={field}>
                <Label htmlFor="min">Minimum per invoice ({TOKEN_SYMBOL})</Label>
                <Input id="min" name="minimum" autoComplete="off" inputMode="decimal" value={minAmt} onChange={(e) => setMinAmt(e.target.value)} className="tnum" />
              </div>
            </div>
            {rehearsal && <Note tone="warn"><b>This is a rehearsal.</b> An interval under 24 hours shows the mechanism but is not a real pilot. Label it that way and keep it out of traction claims.</Note>}
          </section>

          <section aria-labelledby="s-tiers" className="flex flex-col gap-6">
            <h2 id="s-tiers" className="heading text-3xl">Reward tiers</h2>
            {([
              [1, t1, setT1, a1, setA1, v.cost1, v.r1],
              [2, t2, setT2, a2, setA2, v.cost2, v.r2],
            ] as const).map(([n, t, setT, a, setA, cost, reward]) => (
              <div key={n} className="flex flex-col gap-3 border-t border-ink pt-4">
                <h3 className="heading text-2xl">Tier {n}</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className={field}><Label htmlFor={`t${n}`}>Activated wallets required</Label><Input id={`t${n}`} name={`tier${n}-threshold`} autoComplete="off" inputMode="numeric" value={t} onChange={(e) => setT(e.target.value)} className="tnum" /></div>
                  <div className={field}><Label htmlFor={`a${n}`}>Reward ({TOKEN_SYMBOL})</Label><Input id={`a${n}`} name={`tier${n}-reward`} autoComplete="off" inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} className="tnum" /></div>
                </div>
                <EconomicCheck tier={n} reward={reward} cost={cost} />
              </div>
            ))}
          </section>
        </div>

        <aside aria-label="Policy preview and funding" className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
          <div className="flex flex-col gap-4 border border-ink bg-paper p-5">
            <h2 className="heading text-2xl">The agreement</h2>
            <PolicySentence p={{ builder: isAddress(builder) ? builder : undefined, roster: v.roster.length, threshold1: v.th1, reward1: v.r1 ?? 0n, threshold2: v.th2, reward2: v.r2 ?? 0n, minAmount: v.min ?? 0n, gapSeconds: v.gap }} />
            <div className="flex items-baseline justify-between border-t border-rule pt-3">
              <span className="text-mid">Deposit</span>
              <span className="heading text-3xl tnum">{fmtToken(total)} <span className="font-sans text-sm font-normal text-mid">{TOKEN_SYMBOL}</span></span>
            </div>
            {token.balance !== undefined && <p className={lacksFunds ? "text-sm text-alarm" : "text-sm text-mid"}>Your wallet holds {fmtAmount(token.balance)}{lacksFunds ? ", which is not enough." : "."}</p>}
          </div>

          {created ? (
            <div className="flex flex-col gap-4 border border-ink bg-paper p-5" role="status">
              <h2 className="heading text-3xl">Programme #{created.id.toString()} is live</h2>
              <p className="text-sm text-mid">The grant is in escrow and the terms are fixed. Send each merchant their link.</p>
              <p className="text-xs break-all"><span className="text-mid">Policy hash </span><span className="font-mono">{created.policyHash}</span></p>
              <div className="flex flex-wrap gap-2">
                <Button asChild><Link href={`/program/${created.id}`}>Open the dashboard</Link></Button>
                <CopyButton value={`${window.location.origin}/program/${created.id}/merchant`} label="Copy merchant link" />
              </div>
            </div>
          ) : (
            <>
              <label className="flex cursor-pointer items-start gap-3 border border-rule bg-paper p-4 text-sm">
                <Checkbox checked={consent} onCheckedChange={(c) => setConsent(c === true)} className="mt-0.5" />
                <span>
                  Every enrolled merchant has agreed to a public roster and public payment amounts. I accept this cohort and its residual risks: wallet ownership can change hands, and collusion is not detected.
                </span>
              </label>
              {!w.account && <Button size="lg" className="w-full" onClick={w.connect}>Connect wallet to fund</Button>}
              {w.account && w.wrongChain && <Note tone="warn">Your wallet is on another network. <button className="link" onClick={w.switchChain}>Switch to {chain.name}</button></Note>}
              {v.errs.length > 0 && (
                <div className="border border-rule bg-paper p-4 text-sm">
                  <p className="font-semibold">Before you can fund</p>
                  <ul className="mt-1 list-disc flex flex-col gap-0.5 pl-5 text-mid">{v.errs.map((e) => <li key={e}>{e}</li>)}</ul>
                </div>
              )}
              <TxButton variant="outline" state={approveTx.state} disabled={!ready || approved || total === 0n} onClick={approve} doneLabel="Approved">
                {approved ? "1. Approved" : `1. Approve ${fmtAmount(total)}`}
              </TxButton>
              <TxButton state={createTx.state} disabled={!ready || !approved} onClick={create} doneLabel="Funded">2. Create and fund the programme</TxButton>
              <p className="text-xs text-mid">
                {approved && approveTx.state.phase === "idle"
                  ? "Your wallet has already approved this amount."
                  : "Step 1 lets the contract take the deposit and nothing else. No money moves until step 2."}
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
