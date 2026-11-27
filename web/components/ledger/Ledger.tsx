"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Mark, type MarkKind } from "@/components/brand/Mark";
import { Receipt } from "@/components/ledger/Receipt";
import { Disclosure } from "@/components/ui/disclosure";
import { CopyButton } from "@/components/ui/copy-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TOKEN_SYMBOL } from "@/lib/config";
import { chainNowOf, type PaymentMark, type ProgramView, type Timeline } from "@/lib/data";
import { findPaidTx } from "@/lib/history";
import { useQieId } from "@/lib/qieid";
import { useWallet } from "@/lib/wallet";
import { fmtClock, fmtDay, fmtSpan, fmtStamp, fmtToken, short, fmtAmount } from "@/lib/format";
import { cn } from "@/lib/utils";

const STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 2592000];

function offsetLabel(secs: number) {
  if (secs >= 86400) return `+${secs / 86400} d`;
  if (secs >= 3600) return `+${secs / 3600} h`;
  return `+${secs / 60} min`;
}

/** Ticks relative to the programme start; the first and last carry absolute times. */
function axisTicks(start: number, end: number) {
  const span = end - start;
  const step = STEPS.find((s) => span / s <= 6) ?? STEPS[STEPS.length - 1];
  const ticks: { at: number; label: string }[] = [];
  for (let t = start + step; t < end - step / 3; t += step) ticks.push({ at: t, label: offsetLabel(t - start) });
  return ticks;
}

/**
 * Decelerating stagger: early rows are spaced out, later rows arrive almost together, and the whole cascade
 * is bounded (about 270ms) however long the roster is. Uniform stagger reads as a metronome.
 */
const cascade = (i: number) => Math.round(280 * (1 - 1 / (1 + i * 0.55)));

const pctOf = (t: number, start: number, end: number) => Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));

function stateOf(t: Timeline, now: number): { kind: MarkKind; label: string; detail?: string } {
  if (t.activated) return { kind: "activated", label: "Activated" };
  if (t.firstPaidAt === undefined) return { kind: "enrolled", label: "Enrolled" };
  if (t.repeatEligibleAt !== undefined && now < t.repeatEligibleAt) {
    return { kind: "payment", label: "First payment recorded", detail: `repeat counts from ${fmtClock(t.repeatEligibleAt)}` };
  }
  return { kind: "payment", label: "Awaiting repeat payment" };
}

function markTip(m: PaymentMark, gap: number, first?: number) {
  const what =
    m.role === "first" ? "Payment 1"
    : m.role === "activation" ? "Payment 2 (activation)"
    : first !== undefined && m.at < first + gap ? "Repeat too early (does not count)" : "Extra payment (does not count)";
  return { title: `${what} · ${fmtAmount(m.amount)}`, detail: `${fmtStamp(m.at)} · payer ${short(m.payer)}` };
}

function Track({
  t, v, now, index, tierBands,
}: { t: Timeline; v: ProgramView; now: number; index: number; tierBands: { at: number; claimable: boolean }[] }) {
  const { start, end, minGap } = v;
  const ticks = useMemo(() => axisTicks(start, end), [start, end]);
  const delay = cascade(index);
  const nowPct = now > start && now < end ? pctOf(now, start, end) : undefined;
  const barFrom = t.firstPaidAt !== undefined ? pctOf(t.firstPaidAt, start, end) : undefined;
  const barTo = t.firstPaidAt !== undefined ? pctOf(t.firstPaidAt + minGap, start, end) : undefined;
  return (
    <span className="relative block h-10 md:h-[3.25rem]" aria-hidden>
      <span className="absolute inset-y-0 right-3 left-3">
        {ticks.map((k) => (
          <span key={k.at} className="absolute inset-y-0 w-px bg-rule/70" style={{ left: `${pctOf(k.at, start, end)}%` }} />
        ))}
        {tierBands.map((b, i) => (
          <span key={i}>
            {b.claimable && (
              <span className="absolute inset-y-0 right-0 bg-hivis/35" style={{ left: `${pctOf(b.at, start, end)}%` }} />
            )}
            <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-mid" style={{ left: `${pctOf(b.at, start, end)}%` }} />
          </span>
        ))}
        {nowPct !== undefined && <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${nowPct}%` }} />}
        {barFrom !== undefined && barTo !== undefined && barTo > barFrom && (
          <span
            className="interval absolute top-1/2 h-1.5 -translate-y-1/2 motion-safe:animate-fade-soft"
            style={{ left: `${barFrom}%`, width: `${barTo - barFrom}%`, animationDelay: `${delay + 70}ms` }}
          />
        )}
        {barTo !== undefined && barFrom !== undefined && barTo > barFrom && (
          <span className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-ink" style={{ left: `${barTo}%` }} />
        )}
        {t.marks.map((m, k) => {
          const kind: MarkKind = m.role === "first" ? "payment" : m.role === "activation" ? "activated" : "extra";
          return (
            <Tooltip key={m.invoiceId.toString()}>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    "absolute top-1/2 -translate-x-1/2 -translate-y-1/2",
                    // lead (first payment) stamps down, the activation lands from higher and after it (cause, then effect); extras only fade
                    m.role === "first" && "motion-safe:animate-mark-in",
                    m.role === "activation" && "motion-safe:animate-mark-big",
                    m.role === "extra" && "motion-safe:animate-fade-soft",
                  )}
                  style={{ left: `${pctOf(m.at, start, end)}%`, animationDelay: `${delay + (m.role === "activation" ? 130 : m.role === "extra" ? 90 : 0)}ms` }}
                >
                  <Mark kind={kind} />
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {(() => { const tip = markTip(m, minGap, t.firstPaidAt); return (<><span className="block font-medium">{tip.title}</span><span className="block text-mid">{tip.detail}</span></>); })()}
              </TooltipContent>
            </Tooltip>
          );
        })}
        {t.hiddenExtras > 0 && (
          <span className="absolute top-1/2 right-0 -translate-y-1/2 bg-paper pl-1 font-mono text-[11px] text-mid">+{t.hiddenExtras}</span>
        )}
      </span>
    </span>
  );
}

/** One payment's receipt. If history did not supply the transaction, it is looked up once, and only for a row the visitor has opened. */
function PaymentSlip({ title, m, v }: { title: string; m: PaymentMark; v: ProgramView }) {
  const { read } = useWallet();
  const [tx, setTx] = useState(m.tx);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (m.tx) setTx(m.tx); }, [m.tx]);
  useEffect(() => {
    if (tx || tried || !read) return;
    setTried(true);
    findPaidTx(read, v.id, m.invoiceId, m.at).then((h) => h && setTx(h)).catch(() => undefined);
  }, [tx, tried, read, v.id, m.invoiceId, m.at]);
  return (
    <Receipt
      title={title}
      tx={tx}
      note={!tx && tried ? "The transaction link is not available right now. The receipt above is read from the contract." : undefined}
      fields={[
        { label: "receipt", value: `#${m.invoiceId}` },
        { label: "amount", value: `${fmtAmount(m.amount)}` },
        { label: "paid", value: fmtStamp(m.at) },
        { label: "payer", value: short(m.payer) },
      ]}
    />
  );
}

function Evidence({ t, v }: { t: Timeline; v: ProgramView }) {
  const qieId = useQieId(t.address); // mounts only once the row has been opened, so a lookup happens only for a wallet someone is looking at
  const first = t.marks.find((m) => m.role === "first");
  const act = t.marks.find((m) => m.role === "activation");
  return (
    <div className="grid gap-4 border-t border-rule bg-sunk/60 p-4 md:grid-cols-2 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
        <p className="min-w-0 text-sm">
          <span className="text-mid">Wallet </span>
          {qieId && (
            <span title="A QIE ID that QIE's name service confirms resolves to this address. It is a label, not proof of who runs the wallet.">
              <b translate="no" className="font-semibold">{qieId}</b> <span aria-hidden className="text-mid">·</span>{" "}
            </span>
          )}
          <span translate="no" className="font-mono text-xs break-all select-text">{t.address}</span>
        </p>
        <CopyButton value={typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}#wallet-${t.address}` : ""} label="Copy link to this evidence" />
      </div>
      {first ? <PaymentSlip title="Payment 1" m={first} v={v} /> : <p className="text-sm text-mid md:col-span-2">No qualifying payment has been recorded for this wallet yet.</p>}
      {act ? <PaymentSlip title="Payment 2 · activation" m={act} v={v} /> : first && (
        <div className="self-center text-sm text-mid">
          {t.repeatEligibleAt !== undefined && chainNowOf(v) < t.repeatEligibleAt
            ? <>A repeat payment counts from <b className="font-semibold text-ink">{fmtStamp(t.repeatEligibleAt)}</b>. Payments before then are recorded but do not count.</>
            : <>The repeat interval has passed. The next payment by a customer activates this wallet.</>}
        </div>
      )}
      {act && first && (
        <p className="text-sm text-mid md:col-span-2">
          Second payment came <b className="font-semibold text-ink">{fmtSpan(act.at - first.at)}</b> after the first; the interval is{" "}
          {fmtSpan(v.minGap)}.{t.extraCount > 0 && <> {t.extraCount} other payment{t.extraCount > 1 ? "s" : ""} did not count.</>}
        </p>
      )}
      {!act && first && t.extraCount > 0 && (
        <p className="text-sm text-mid md:col-span-2">{t.extraCount} other payment{t.extraCount > 1 ? "s were" : " was"} recorded and did not count.</p>
      )}
      {t.hiddenExtras > 0 && (
        <p className="text-sm text-mid md:col-span-2">
          {t.hiddenExtras} of those {t.hiddenExtras === t.extraCount ? "payments are" : "payment" + (t.hiddenExtras > 1 ? "s are" : " is")} not drawn on the ledger{v.history.status === "ready" ? " (only the latest few are)" : v.history.status === "loading" ? " (event history is still loading)" : " (event history is not available)"}. They are all listed in the activity below{v.history.status === "ready" && !v.history.complete ? ", as far as the index reaches" : ""}.
        </p>
      )}
    </div>
  );
}

function Row({
  t, v, index, now, open, instant, onToggle, tierBands, rowRef,
}: {
  t: Timeline; v: ProgramView; index: number; now: number; open: boolean; instant: boolean; onToggle: (viaKeyboard: boolean) => void;
  tierBands: { at: number; claimable: boolean }[]; rowRef: (el: HTMLButtonElement | null) => void;
}) {
  const st = stateOf(t, now);
  const panelId = `evidence-${t.address}`;
  return (
    <li id={`wallet-${t.address}`} className="border-b border-rule last:border-b-0">
      <div>
        <button
          ref={rowRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={(e) => onToggle(e.detail === 0)}
          data-ledger-row
          className={cn(
            "grid w-full grid-cols-[1fr_auto] items-center gap-x-3 px-3 py-1 text-left md:grid-cols-[12.5rem_1fr_11.5rem] md:px-4",
            "transition-colors duration-[var(--dur-fast)] hover:bg-sunk active:bg-sunk focus-visible:outline-offset-[-2px]",
            open && "bg-sunk",
          )}
        >
          <span className="flex min-h-11 items-center gap-3 md:min-h-0">
            <Mark kind={st.kind} />
            <span className="font-mono text-[0.8125rem]">{short(t.address)}</span>
          </span>
          <span className="flex items-center justify-end gap-2 text-right text-sm md:order-3">
            <span className={cn(t.activated ? "font-semibold" : "text-mid")}>
              {st.label}
              {st.detail && <span className="block text-xs">{st.detail}</span>}
            </span>
            <ChevronDown className={cn("size-4 shrink-0 text-mid transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)]", open && "rotate-180")} aria-hidden />
          </span>
          <span className="col-span-2 md:order-2 md:col-span-1">
            <Track t={t} v={v} now={now} index={index} tierBands={tierBands} />
          </span>
          <span className="sr-only">
            {`Wallet ${t.address}. ${st.label}. ${t.paidCount} payment${t.paidCount === 1 ? "" : "s"} recorded. ${open ? "Hide" : "Show"} receipts.`}
          </span>
        </button>
        <Disclosure id={panelId} open={open} instant={instant}>
          <Evidence t={t} v={v} />
        </Disclosure>
      </div>
    </li>
  );
}

/**
 * The programme ledger. Every enrolled wallet is a row on one shared time axis; payments are marks,
 * the dashed bar is the repeat interval, the dashed vertical lines are the moments tiers were earned.
 * All of it is derived from contract state and events.
 */
export function Ledger({ v, rows, tiers = true, className }: { v: ProgramView; rows?: Timeline[]; tiers?: boolean; className?: string }) {
  const [now, setNow] = useState(() => chainNowOf(v));
  useEffect(() => {
    setNow(chainNowOf(v));
    const id = setInterval(() => setNow(chainNowOf(v)), 15000);
    return () => clearInterval(id);
  }, [v]);

  const list = rows ?? v.timelines;
  const [openAddr, setOpenAddr] = useState<string>();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Evidence is deep-linkable: #wallet-0x... opens that wallet's receipts (URL reflects state).
  useEffect(() => {
    const m = /^#wallet-(0x[0-9a-fA-F]{40})$/.exec(window.location.hash);
    const hit = m && list.find((x) => x.address.toLowerCase() === m[1].toLowerCase());
    if (hit) {
      setOpenAddr(hit.address);
      requestAnimationFrame(() => document.getElementById(`wallet-${hit.address}`)?.scrollIntoView({ block: "center" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);
  const [instant, setInstant] = useState(false);
  const toggle = (addr: string, viaKeyboard: boolean) => {
    const next = openAddr === addr ? undefined : addr;
    setInstant(viaKeyboard); // keyboard-triggered toggles do not animate
    setOpenAddr(next);
    window.history.replaceState(null, "", next ? `#wallet-${next}` : window.location.pathname + window.location.search);
  };
  const t = v.program.terms;
  const bands = tiers
    ? ([
        { at: v.tierEarnedAt[0], state: v.tiers[0], label: `Tier 1 earned · ${fmtAmount(t.amount1)}${v.tiers[0] === 2 ? " · claimed" : ""}` },
        { at: v.tierEarnedAt[1], state: v.tiers[1], label: `Tier 2 earned · ${fmtAmount(t.amount2)}${v.tiers[1] === 2 ? " · claimed" : ""}` },
      ] as const).filter((b) => b.at !== undefined)
    : [];
  // Two tiers earned close together share one label so the header never collides with itself.
  const labels = bands.length === 2 && Math.abs(pctOf(bands[0].at as number, v.start, v.end) - pctOf(bands[1].at as number, v.start, v.end)) < 24
    ? [{ at: bands[0].at as number, label: `Tiers 1 and 2 earned · ${fmtAmount(t.amount1 + t.amount2)}` }]
    : bands.map((b) => ({ at: b.at as number, label: b.label }));
  const tierBands = bands.map((b) => ({ at: b.at as number, claimable: b.state === 1 }));
  const ticks = useMemo(() => axisTicks(v.start, v.end), [v.start, v.end]);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const els = refs.current.filter(Boolean) as HTMLButtonElement[];
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    els[Math.min(els.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };

  return (
    <section aria-label="Programme ledger" className={cn("border border-ink bg-paper", className)}>
      <div className="grid grid-cols-1 border-b border-ink px-3 pt-2 pb-2 md:grid-cols-[12.5rem_1fr_11.5rem] md:px-4" aria-hidden>
        <span className="hidden self-end text-sm text-mid md:block">Enrolled wallet</span>
        <span className={cn("relative block", labels.length ? "h-14" : "h-8")}>
          <span className="absolute inset-y-0 right-3 left-3">
            {labels.map((b, i) => {
              const pct = pctOf(b.at, v.start, v.end);
              return (
                <span
                  key={i}
                  className="heading absolute top-0 bg-paper px-1.5 text-sm whitespace-nowrap"
                  style={{ left: `${pct}%`, transform: pct < 24 ? "translateX(-6px)" : pct > 76 ? "translateX(calc(-100% + 6px))" : "translateX(-50%)" }}
                >
                  {b.label}
                </span>
              );
            })}
            <span className="absolute bottom-0 left-0 font-mono text-[11px] text-mid"><span className="hidden lg:inline">{fmtStamp(v.start)}</span><span className="lg:hidden">start</span></span>
            {ticks.filter((k) => { const pc = pctOf(k.at, v.start, v.end); return pc >= 17 && pc <= 83; }).map((k) => (
              <span
                key={k.at}
                className="absolute bottom-0 -translate-x-1/2 font-mono text-[11px] text-mid max-md:[&:nth-child(even)]:hidden"
                style={{ left: `${pctOf(k.at, v.start, v.end)}%` }}
              >
                {k.label}
              </span>
            ))}
            <span className="absolute right-0 bottom-0 font-mono text-[11px] text-mid"><span className="hidden lg:inline">{fmtStamp(v.end)}</span><span className="lg:hidden">end</span></span>
          </span>
        </span>
        <span className="hidden self-end text-right text-sm text-mid md:block">Status</span>
      </div>

      {list.length === 0 ? (
        <p className="p-6 text-sm text-mid">No wallets to show.</p>
      ) : (
        <ul onKeyDown={onKeyDown}>
          {list.map((tl, i) => (
            <Row
              key={tl.address}
              t={tl}
              v={v}
              index={i}
              now={now}
              open={openAddr === tl.address}
              instant={instant}
              onToggle={(kb) => toggle(tl.address, kb)}
              tierBands={tierBands}
              rowRef={(el) => { refs.current[i] = el; }}
            />
          ))}
        </ul>
      )}

      <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-ink px-3 py-3 text-sm text-mid md:px-4" aria-label="Legend">
        <li className="flex items-center gap-2"><Mark kind="enrolled" /> Enrolled</li>
        <li className="flex items-center gap-2"><Mark kind="payment" /> Payment recorded</li>
        <li className="flex items-center gap-2"><Mark kind="activated" className="mx-[3px]" /> Activated</li>
        <li className="flex items-center gap-2"><Mark kind="extra" /> Does not count</li>
        <li className="flex items-center gap-2"><span aria-hidden className="interval inline-block h-1.5 w-8" /> Repeat interval</li>
        {tiers && <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-4 border-l-[1.5px] border-dashed border-mid" /> Tier earned</li>}
        <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-4 w-px bg-ink" /> Now</li>
      </ul>
    </section>
  );
}

/** Loading placeholder with the ledger's proportions, so the page does not jump when data arrives. */
export function LedgerSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="border border-ink bg-paper" aria-busy="true" aria-label="Reading the programme from the chain">
      <div className="h-[3.25rem] border-b border-ink" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[3.5rem] items-center gap-4 border-b border-rule px-4 last:border-b-0">
          <span className="size-3.5 border-[1.5px] border-rule" />
          <span className="h-3 w-28 rounded-sm bg-rule/70 motion-safe:animate-pulse-slow" style={{ animationDelay: `${i * 120}ms` }} />
          <span className="h-px flex-1 bg-rule" />
        </div>
      ))}
    </div>
  );
}
