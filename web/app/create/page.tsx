"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { isAddress, type Address } from "viem";
import { Badge, ConnectBar, NotConfigured, Notice, TxStatus, useTx } from "../../components/ui";
import { fmtDuration, fmtToken, parseToken, short } from "../../lib/format";
import { TOKEN_SYMBOL } from "../../lib/config";
import { useWallet } from "../../lib/wallet";

const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const UNIT = { minutes: 60, hours: 3600, days: 86400 } as const;

export default function Create() {
  const w = useWallet();
  const [builder, setBuilder] = useState("");
  const [rosterText, setRosterText] = useState("");
  const [minAmt, setMinAmt] = useState("0.5");
  const [start, setStart] = useState(() => toLocal(new Date()));
  const [end, setEnd] = useState(() => toLocal(new Date(Date.now() + 7 * 86400000)));
  const [gapN, setGapN] = useState("24");
  const [gapUnit, setGapUnit] = useState<keyof typeof UNIT>("hours");
  const [t1, setT1] = useState("2"); const [a1, setA1] = useState("5");
  const [t2, setT2] = useState("4"); const [a2, setA2] = useState("20");
  const [consent, setConsent] = useState(false);
  const approveTx = useTx(); const createTx = useTx();
  const [created, setCreated] = useState<{ id: bigint; hash?: string }>();
  const [approved, setApproved] = useState(false);

  const v = useMemo(() => {
    const tokens = rosterText.split(/[\s,;]+/).filter(Boolean);
    const invalid = tokens.filter((t) => !isAddress(t));
    const lower = tokens.map((t) => t.toLowerCase());
    const dupes = [...new Set(lower.filter((t, i) => lower.indexOf(t) !== i))];
    const roster = tokens.filter((t) => isAddress(t)) as Address[];
    const min = parseToken(minAmt); const r1 = parseToken(a1); const r2 = parseToken(a2);
    const th1 = Number(t1), th2 = Number(t2);
    const s = Math.floor(new Date(start).getTime() / 1000), e = Math.floor(new Date(end).getTime() / 1000);
    const gap = Number(gapN) * UNIT[gapUnit];
    const errs: string[] = [];
    if (!isAddress(builder)) errs.push("Enter a valid builder address.");
    else if (w.account && builder.toLowerCase() === w.account.toLowerCase()) errs.push("The builder cannot be the funder.");
    if (invalid.length) errs.push(`${invalid.length} roster entr${invalid.length > 1 ? "ies are" : "y is"} not a valid address.`);
    if (dupes.length) errs.push("Duplicate roster entries are not allowed.");
    if (tokens.length < 3 || tokens.length > 50) errs.push("The roster must contain 3 to 50 wallets.");
    if (roster.some((a) => a.toLowerCase() === builder.toLowerCase() || a.toLowerCase() === w.account?.toLowerCase())) errs.push("The roster cannot include the funder or the builder.");
    if (!min || min === 0n) errs.push("Enter a positive minimum amount.");
    if (!(e > s) || e * 1000 <= Date.now()) errs.push("The end must be after the start and in the future.");
    if (!(gap > 0) || gap >= e - s) errs.push("The repeat interval must be positive and shorter than the programme window.");
    if (!r1 || !r2 || r1 === 0n || r2 === 0n) errs.push("Both tier rewards must be positive.");
    if (!(th1 >= 1 && th1 < th2 && th2 <= tokens.length)) errs.push("Thresholds must be strictly increasing and no larger than the roster size.");
    const cost = (th: number) => (min ? 2n * min * BigInt(th) : 0n);
    return { tokens, roster, dupes, invalid, min, r1, r2, th1, th2, s, e, gap, errs, cost1: cost(th1), cost2: cost(th2) };
  }, [builder, rosterText, minAmt, start, end, gapN, gapUnit, t1, a1, t2, a2, w.account]);

  const total = (v.r1 ?? 0n) + (v.r2 ?? 0n);
  const rehearsal = v.gap > 0 && v.gap < 86400;
  const ready = v.errs.length === 0 && consent && !!w.account && !w.wrongChain && !!w.write;

  async function approve() {
    if (!w.write || !w.account) return;
    const ok = await approveTx.run("Approve " + TOKEN_SYMBOL, (onHash) => w.write!.ensureAllowance(w.account!, total, { onHash }).then(() => true));
    if (ok) setApproved(true);
  }
  async function create() {
    if (!w.write || !v.r1 || !v.r2 || !v.min) return;
    const r = await createTx.run("Programme created", (onHash) => w.write!.createProgram(
      { beneficiary: builder as Address, start: BigInt(v.s), end: BigInt(v.e), minGap: BigInt(v.gap), minAmount: v.min! },
      v.roster, [{ threshold: v.th1, amount: v.r1! }, { threshold: v.th2, amount: v.r2! }], { onHash }));
    if (r) setCreated({ id: r.programId, hash: r.hash });
  }

  const warn = (cost: bigint, reward: bigint | undefined) => reward !== undefined && cost > 0n && reward > cost;

  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-semibold tracking-tight">Create programme</h1>
        <p className="mt-1 text-mute">Terms freeze at funding. The full grant is deposited in the same transaction that creates the programme.</p></div>
      {!w.read && <NotConfigured />}
      <ConnectBar />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <div className="card space-y-4">
            <div><label className="label" htmlFor="b">Builder address (beneficiary)</label>
              <input id="b" className="input mono" placeholder="0x…" value={builder} onChange={(e) => setBuilder(e.target.value.trim())} /></div>
            <div><label className="label" htmlFor="r">Enrolled merchant wallets (3–50; paste addresses, one per line)</label>
              <textarea id="r" className="input mono min-h-[9rem]" value={rosterText} onChange={(e) => setRosterText(e.target.value)} placeholder={"0x…\n0x…\n0x…"} />
              <p className="mt-1 text-xs text-mute">{v.tokens.length} entered · {v.roster.length} valid
                {v.dupes.length > 0 && <span className="text-bad"> · {v.dupes.length} duplicate{v.dupes.length > 1 ? "s" : ""}: {v.dupes.map((d) => short(d)).join(", ")}</span>}
                {v.invalid.length > 0 && <span className="text-bad"> · {v.invalid.length} invalid</span>}</p></div>
          </div>
          <div className="card grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="s">Start</label><input id="s" type="datetime-local" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div><label className="label" htmlFor="e">End (also the invoice expiry)</label><input id="e" type="datetime-local" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            <div><label className="label" htmlFor="m">Minimum per invoice ({TOKEN_SYMBOL})</label><input id="m" className="input" inputMode="decimal" value={minAmt} onChange={(e) => setMinAmt(e.target.value)} /></div>
            <div><label className="label" htmlFor="g">Repeat interval</label>
              <div className="flex gap-2"><input id="g" className="input" inputMode="numeric" value={gapN} onChange={(e) => setGapN(e.target.value)} />
                <select aria-label="Interval unit" className="input max-w-[7rem]" value={gapUnit} onChange={(e) => setGapUnit(e.target.value as keyof typeof UNIT)}>
                  <option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option></select></div></div>
          </div>
          <div className="card space-y-4">
            <h2 className="text-sm font-semibold">Reward tiers</h2>
            {[["1", t1, setT1, a1, setA1, v.cost1, v.r1], ["2", t2, setT2, a2, setA2, v.cost2, v.r2]].map(([n, t, st, a, sa, cost, reward]: any) => (
              <div key={n} className="grid gap-3 sm:grid-cols-2">
                <div><label className="label" htmlFor={`t${n}`}>Tier {n}: activated merchants required</label><input id={`t${n}`} className="input" inputMode="numeric" value={t} onChange={(e) => st(e.target.value)} /></div>
                <div><label className="label" htmlFor={`a${n}`}>Tier {n}: reward ({TOKEN_SYMBOL})</label><input id={`a${n}`} className="input" inputMode="decimal" value={a} onChange={(e) => sa(e.target.value)} /></div>
                <p className={`sm:col-span-2 text-xs ${warn(cost, reward) ? "font-medium text-warn" : "text-mute"}`}>
                  Minimum cost to force tier {n}: 2 × {minAmt || "0"} × {t || "0"} = {fmtToken(cost)} {TOKEN_SYMBOL} (paid to the merchants).
                  {warn(cost, reward) && " The reward exceeds this cost: a colluding builder could profit by paying merchants itself. Raise the minimum or accept the risk knowingly."}</p>
              </div>))}
            <p className="text-xs text-mute">This is a deterrent the funder sets, not a security guarantee.</p>
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <div className="card space-y-3 text-sm">
            <div className="flex items-center justify-between"><h2 className="font-semibold">Policy preview</h2>{rehearsal && <Badge tone="warn">Rehearsal</Badge>}</div>
            <p className="leading-relaxed text-mute">
              Builder{isAddress(builder) && <> <span className="mono text-ink">{short(builder)}</span></>} earns{" "}
              <b className="text-ink">{fmtToken(v.r1 ?? 0n)} {TOKEN_SYMBOL}</b> once <b className="text-ink">{v.th1 || "N"}</b> of the{" "}
              <b className="text-ink">{v.tokens.length}</b> enrolled wallets are activated, and a further{" "}
              <b className="text-ink">{fmtToken(v.r2 ?? 0n)} {TOKEN_SYMBOL}</b> at <b className="text-ink">{v.th2 || "N"}</b>. A wallet activates by receiving two settled invoices of at least{" "}
              <b className="text-ink">{minAmt || "0"} {TOKEN_SYMBOL}</b> inside the window, the second at least{" "}
              <b className="text-ink">{v.gap > 0 ? fmtDuration(v.gap) : "…"}</b> after the first. Unearned tiers are refundable to you after the end.</p>
            <div className="border-t border-rule pt-3 text-mute">Deposit now: <b className="text-ink">{fmtToken(total)} {TOKEN_SYMBOL}</b></div>
            {rehearsal && <Notice tone="warn">Short interval: label this a rehearsal and exclude it from traction claims.</Notice>}
          </div>
          <label className="card flex gap-3 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I confirm every enrolled merchant has consented to a public roster and public payment amounts, and I accept the cohort and its residual risks (wallet ownership can change hands; collusion is not detected).</span></label>
          {v.errs.length > 0 && <Notice tone="warn"><ul className="list-disc pl-4">{v.errs.map((e) => <li key={e}>{e}</li>)}</ul></Notice>}
          {created ? (
            <Notice tone="accent">Programme <b>#{created.id.toString()}</b> created. <Link className="underline" href={`/program/${created.id}`}>Open dashboard</Link></Notice>
          ) : (
            <div className="space-y-3">
              <button className="btn-ghost w-full" disabled={!ready || approveTx.busy || approved || v.errs.length > 0} onClick={approve}>
                {approved ? "✓ 1. Approved" : `1. Approve ${fmtToken(total)} ${TOKEN_SYMBOL}`}</button>
              <TxStatus state={approveTx.state} />
              <button className="btn-accent w-full" disabled={!ready || !approved || createTx.busy} onClick={create}>2. Create and fund programme</button>
              <TxStatus state={createTx.state} />
            </div>)}
        </aside>
      </div>
    </div>
  );
}
