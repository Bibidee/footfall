"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Mark, type MarkKind } from "@/components/brand/Mark";
import { Receipt } from "@/components/ledger/Receipt";
import { PadStrip } from "@/components/sequencer/PadStrip";
import { Disclosure } from "@/components/ui/disclosure";
import { CopyButton } from "@/components/ui/copy-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TOKEN_SYMBOL } from "@/lib/config";
import { chainNowOf, type PaymentMark, type ProgramView, type Timeline } from "@/lib/data";
import { findPaidTx } from "@/lib/history";
import { useQieId } from "@/lib/qieid";
import { useWallet } from "@/lib/wallet";
import { fmtClock, fmtDay, fmtSpan, fmtStamp, fmtToken, short, fmtAmount } from "@/lib/format";
import { axisTicks, pctOf } from "@/lib/ledger-geometry";
import { ledsFor, stepCount, type Led } from "@/lib/sequencer";
import { cn } from "@/lib/utils";

/**
 * Decelerating stagger: early rows are spaced out, later rows arrive almost together, and the whole cascade
 * is bounded (about 270ms) however long the roster is. Uniform stagger reads as a metronome.
 */
const cascade = (i: number) => Math.round(280 * (1 - 1 / (1 + i * 0.55)));

function stateOf(t: Timeline, now: number): { kind: MarkKind; label: string; detail?: string } {
  if (t.activated) return { kind: "activated", label: "Activated" };
  if (t.firstPaidAt === undefined) return { kind: "enrolled", label: "Enrolled" };
  if (t.repeatEligibleAt !== undefined && now < t.repeatEligibleAt) {
    return { kind: "payment", label: "First payment recorded", detail: `repeat counts from ${fmtClock(t.repeatEligibleAt)}` };
  }
  return { kind: "payment", label: "Awaiting repeat payment" };
}

function markTip(l: Led, gap: number, first?: number) {
  const what =
    l.kind === "first" ? "Payment 1"
    : l.kind === "go" ? "Payment 2 (activation)"
    : first !== undefined && l.at < first + gap ? "Repeat too early (does not count)" : "Extra payment (does not count)";
  return { title: `${what} · ${fmtAmount(l.amount)}`, detail: `${fmtStamp(l.at)} · payer ${short(l.payer)}` };
}

function Track({
  t, v, now, index, tierBands,
}: { t: Timeline; v: ProgramView; now: number; index: number; tierBands: { at: number; claimable: boolean }[] }) {
  const { start, end, minGap } = v;
  const n = useMemo(() => stepCount(end - start, minGap), [start, end, minGap]);
  const leds = useMemo(() => ledsFor(t, v, n), [t, v, n]);
  const delay = cascade(index);
  const nowPct = now > start && now < end ? pctOf(now, start, end) : undefined;
  return (
    <span className="relative block py-1.5" aria-hidden>
      <PadStrip
        leds={leds} n={n} start={start} end={end} gap={minGap} padClass="h-9 md:h-10" ledStep="0.95rem"
        // lead (first payment) pops in, the activation lands after it (cause, then effect); extras arrive last and quiet
        delayOf={(l) => delay + (l.kind === "go" ? 130 : l.kind === "extra" ? 90 : 0)}
        wrapLed={(l, led) => {
          const tip = markTip(l, minGap, t.firstPaidAt);
          return (
            <Tooltip>
              <TooltipTrigger asChild>{led}</TooltipTrigger>
              <TooltipContent><span className="block font-medium">{tip.title}</span><span className="block text-lcd-mid">{tip.detail}</span></TooltipContent>
            </Tooltip>
          );
        }}
        over={
          <>
            {tierBands.map((b, i) => (
              <span key={i} aria-hidden className="pointer-events-none absolute inset-0">
                {b.claimable && <span className="absolute inset-y-0 right-0 rounded-md bg-hivis/45 mix-blend-multiply" style={{ left: `${pctOf(b.at, start, end)}%`, width: `${100 - pctOf(b.at, start, end)}%` }} />}
                <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-ink/70" style={{ left: `${pctOf(b.at, start, end)}%` }} />
              </span>
            ))}
            {nowPct !== undefined && <span className="pointer-events-none absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-led" style={{ left: `${nowPct}%` }} />}
            {t.hiddenExtras > 0 && (
              <span className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 rounded bg-white/85 px-1 font-mono text-[11px] text-mid">+{t.hiddenExtras}</span>
            )}
          </>
        }
      />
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
    <div className="mx-1 mb-2 grid gap-4 rounded-xl bg-white/55 p-4 shadow-well md:grid-cols-2 md:p-5">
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
            "rounded-xl transition-colors duration-[var(--dur-fast)] hover:bg-white/55 active:bg-white/55 focus-visible:outline-offset-[-2px]",
            open && "bg-white/60",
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
    <section aria-label="Programme ledger" className={cn("device p-2 md:p-4", className)}>
      <div className="grid grid-cols-1 border-b border-rule px-3 pt-2 pb-2 md:grid-cols-[12.5rem_1fr_11.5rem] md:px-4" aria-hidden>
        <span className="hidden self-end text-sm text-mid md:block">Enrolled wallet</span>
        <span className={cn("relative block", labels.length ? "h-14" : "h-8")}>
          <span className="absolute inset-0">
            {labels.map((b, i) => {
              const pct = pctOf(b.at, v.start, v.end);
              return (
                <span
                  key={i}
                  className="heading absolute top-0 rounded-full bg-hivis px-2.5 py-0.5 text-sm whitespace-nowrap text-ink shadow-raised"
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

      <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-rule px-3 py-3 text-sm text-mid md:px-4" aria-label="Legend">
        <li className="flex items-center gap-2"><Mark kind="enrolled" /> Enrolled</li>
        <li className="flex items-center gap-2"><Mark kind="payment" /> Payment recorded</li>
        <li className="flex items-center gap-2"><Mark kind="activated" className="mx-[3px]" /> Activated</li>
        <li className="flex items-center gap-2"><Mark kind="extra" /> Does not count</li>
        <li className="flex items-center gap-2"><span aria-hidden className="interval inline-block h-0.5 w-8" /> Repeat interval</li>
        {tiers && <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-4 border-l-[1.5px] border-dashed border-ink/70" /> Tier earned</li>}
        <li className="flex items-center gap-2"><span aria-hidden className="inline-block h-4 w-0.5 rounded-full bg-led" /> Now</li>
      </ul>
    </section>
  );
}

/** Loading placeholder with the ledger's proportions, so the page does not jump when data arrives. */
export function LedgerSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="device p-2 md:p-4" aria-busy="true" aria-label="Reading the programme from the chain">
      <div className="h-[3.25rem] border-b border-rule" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[3.5rem] items-center gap-4 px-3 md:px-4">
          <span className="mark" data-mark="enrolled" />
          <span className="h-3 w-28 rounded bg-sunk motion-safe:animate-pulse-slow" style={{ animationDelay: `${i * 120}ms` }} />
          <span className="h-9 flex-1 rounded-[9px] bg-sunk" />
        </div>
      ))}
    </div>
  );
}
