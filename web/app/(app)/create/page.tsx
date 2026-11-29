"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseEventLogs } from "viem";
import { PageHeader } from "@/components/shell/PageHeader";
import { Agreement } from "@/components/wizard/Agreement";
import { StageCohort } from "@/components/wizard/StageCohort";
import { StageConditions } from "@/components/wizard/StageConditions";
import { StageDetails } from "@/components/wizard/StageDetails";
import { StageFund, type Created } from "@/components/wizard/StageFund";
import { StageMilestones } from "@/components/wizard/StageMilestones";
import { StageReview } from "@/components/wizard/StageReview";
import { Stepper } from "@/components/wizard/Stepper";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/ui/states";
import { chain } from "@/lib/config";
import { useChainClock } from "@/lib/clock";
import { checkPolicyHash } from "@/lib/policy";
import { normaliseQieName, useNameResolutions } from "@/lib/qieid";
import { useTokenAccount } from "@/lib/token";
import { useTx } from "@/lib/tx";
import { useFundingReadiness } from "@/lib/useFunding";
import { useWallet } from "@/lib/wallet";
import { EMPTY_ACKS, STAGES, acknowledged, evaluate, initialDraft, presetFields, type AckId, type Draft, type PresetId } from "@/lib/wizard";
import { footfallAbi } from "../../../../helper";

/** Fields that belong to a preset: editing one makes the programme custom. */
const PRESET_KEYS: (keyof Draft)[] = ["start", "end", "gapN", "gapUnit", "minAmt", "t1", "a1", "t2", "a2"];

export default function Create() {
  const w = useWallet();
  const token = useTokenAccount();
  const chainNow = useChainClock();
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [stage, setStage] = useState(0);
  const [attempted, setAttempted] = useState<boolean[]>(() => STAGES.map(() => false));
  const [now, setNow] = useState(0);
  const [created, setCreated] = useState<Created>();
  const [approvedFor, setApprovedFor] = useState<{ account: string; amount: bigint; hash?: string }>();
  const [ackState, setAckState] = useState<{ key: string; ack: Record<AckId, boolean> }>({ key: "", ack: { ...EMPTY_ACKS } });
  const [notice, setNotice] = useState<string>();
  const approveTx = useTx("approve-qusdc");
  const createTx = useTx("create-programme");
  const revokeTx = useTx("revoke-qusdc");
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLDivElement>(null);

  // Chain time: read once, then kept moving. Start and end default from it (the contract compares against block.timestamp).
  useEffect(() => {
    const read = () => setNow(chainNow());
    const first = setTimeout(() => {
      read();
      setDraft((d) => (d.start && d.end ? d : { ...d, ...pick(presetFields(d.preset === "custom" ? "pilot" : d.preset, chainNow()), ["start", "end"]) }));
    }, 400);
    const every = setInterval(read, 20_000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [chainNow]);

  // Names a person typed (cohort lines and the builder) are resolved through QIE ID, a few at a time.
  const names = useMemo(() => {
    const set = new Set<string>();
    for (const raw of [...draft.entries, draft.beneficiary]) if (/\.qie$/i.test(raw.trim())) { const n = normaliseQieName(raw); if (n) set.add(n); }
    return [...set];
  }, [draft.entries, draft.beneficiary]);
  const resolutions = useNameResolutions(names);

  const ev = useMemo(() => evaluate(draft, { nowMs: now || Date.now(), funder: w.account, resolutions }), [draft, now, w.account, resolutions]);

  // Acknowledgements belong to the exact terms they were given for: change a term and they must be given again.
  const termsKey = useMemo(() => (ev.call ? JSON.stringify([ev.call.policy, ev.call.roster, ev.call.tiers], (_, v) => (typeof v === "bigint" ? v.toString() : v)) : ""), [ev.call]);
  const ack = ackState.key === termsKey && termsKey !== "" ? ackState.ack : EMPTY_ACKS;

  const total = ev.call?.total ?? 0n;
  const allowance = token.allowance;
  const approvedHere = !!approvedFor && approvedFor.account === w.account && total > 0n && approvedFor.amount >= total;
  const approved = (allowance !== undefined && total > 0n && allowance >= total) || approvedHere;
  const lacksFunds = token.balance !== undefined && total > 0n && token.balance < total;
  const connected = !!w.write && !w.wrongChain;
  const readiness = useFundingReadiness(ev.cohort.ok);
  const busy = approveTx.busy || createTx.busy || revokeTx.busy;

  const complete = useMemo(() => [
    ev.issues[0].length === 0 && ev.builder.status === "ok",
    ev.issues[1].length === 0 && ev.cohort.complete,
    ev.issues[2].length === 0,
    ev.issues[3].length === 0 && !!ev.milestones.terms,
    !!ev.call && acknowledged(ev, ack),
    !!created,
  ], [ev, ack, created]);
  const reach = complete.findIndex((c) => !c) === -1 ? STAGES.length - 1 : complete.findIndex((c) => !c);
  const canFund = !!ev.call && acknowledged(ev, ack) && connected && !lacksFunds && !created;

  // If an earlier stage stops being complete while a later one is open (the wallet changed to one that is in the cohort, say), step back to it.
  useEffect(() => {
    if (!created && stage > reach && !busy) { setStage(reach); setNotice(`Stage ${reach + 1} needs attention again: ${STAGES[reach].title.toLowerCase()}.`); }
  }, [stage, reach, created, busy]);

  // A half-filled form is nothing saved anywhere: warn before it is lost. A transaction that may have gone through is worth keeping the page for too.
  const dirty = !created && (draft.beneficiary !== "" || draft.entries.length > 0 || createTx.state.phase === "uncertain" || busy);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const go = useCallback((i: number) => {
    if (busy || created) return;
    setStage(i); setNotice(undefined);
    requestAnimationFrame(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: "start", behavior: "auto" }); });
  }, [busy, created]);

  const next = () => {
    if (complete[stage]) return go(stage + 1);
    setAttempted((a) => a.map((x, i) => (i === stage ? true : x)));
    requestAnimationFrame(() => summary.current?.focus());
  };

  const patch = useCallback((p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p, preset: (Object.keys(p) as (keyof Draft)[]).some((k) => PRESET_KEYS.includes(k)) ? "custom" : d.preset }));
  }, []);
  const applyPreset = useCallback((id: Exclude<PresetId, "custom">) => {
    setDraft((d) => ({ ...d, ...presetFields(id, chainNow()), preset: id }));
  }, [chainNow]);

  async function approve() {
    if (!w.write || !w.account || !ev.call) return;
    const amount = ev.call.total;
    const account = w.account;
    let hash: string | undefined;
    const ok = await approveTx.run("Approval", (onHash) => w.write!.ensureAllowance(account, amount, { onHash: (h) => { hash = h; onHash(h); } }).then(() => true));
    if (ok) { setApprovedFor({ account, amount, hash }); token.refresh(); void readiness.refresh(); }
  }

  /** After creation: show what the programme says on the chain itself, not what the form said. */
  const finish = useCallback(async (id: bigint, hash: string, policyHash: string, roster: readonly string[]) => {
    setCreated({ id, hash, policyHash, approvalHash: approvedFor?.hash, roster });
    token.refresh(); void readiness.refresh();
    if (!w.read) return;
    try {
      const [prog, onChainRoster, esc] = await Promise.all([w.read.getProgram(id), w.read.getRoster(id), w.read.escrow(id)]);
      const check = checkPolicyHash({ chainId: chain.id, contract: w.read.address, programId: id, terms: prog.terms, roster: onChainRoster, stored: prog.policyHash });
      setCreated((c) => (c && c.id === id ? { ...c, funded: esc[0], check, policyHash: prog.policyHash } : c));
    } catch { /* the confirmation above stands; the read-back can be repeated from the dashboard */ }
  }, [approvedFor, token, readiness, w.read]);

  async function createProgramme() {
    if (!w.write || !ev.call) return;
    const call = ev.call;
    const r = await createTx.run("Programme created", (onHash) => w.write!.createProgram(call.policy, call.roster, call.tiers, { onHash }));
    if (r) await finish(r.programId, r.hash, r.policyHash, call.roster);
  }

  /** From "submitted, outcome not known": the receipt, once it exists, says which programme this was (also after the page was reopened and the form is gone). */
  const recheckCreate = () => {
    const call = ev.call;
    const hash = createTx.state.phase === "uncertain" ? createTx.state.hash : undefined;
    void createTx.recheck((receipt) => {
      const logs = receipt.logs.filter((l) => !!w.read && l.address.toLowerCase() === w.read.address.toLowerCase());
      const [made] = parseEventLogs({ abi: footfallAbi, eventName: "ProgramCreated", logs: logs as never });
      if (made && hash) {
        // The roster comes from the programme itself when the form is gone, so recovery never depends on what was typed.
        void (async () => {
          const roster = call?.roster ?? (w.read ? await w.read.getRoster(made.args.programId).catch(() => []) : []);
          await finish(made.args.programId, hash, made.args.policyHash, roster);
        })();
      } else { createTx.reset(); setNotice("The transaction that was found is not a programme creation (it may be the approval). Check the explorer, then press Create and fund again if no programme was made."); }
    });
  };

  // A hash remembered from before a reload is looked up once, so a programme that was created while the page was closed is found at once.
  const restoredHash = createTx.state.phase === "uncertain" && createTx.state.restored ? createTx.state.hash : undefined;
  const autoChecked = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!restoredHash || autoChecked.current === restoredHash || !w.read) return;
    autoChecked.current = restoredHash;
    recheckCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoredHash, w.read]);

  async function revoke() {
    if (!w.write) return;
    const ok = await revokeTx.run("Approval withdrawn", (onHash) => w.write!.revokeAllowance({ onHash }).then(() => true));
    if (ok) { setApprovedFor(undefined); approveTx.reset(); token.refresh(); }
  }

  const restart = () => {
    setDraft(initialDraft()); setStage(0); setAttempted(STAGES.map(() => false)); setCreated(undefined); setApprovedFor(undefined);
    setAckState({ key: "", ack: { ...EMPTY_ACKS } }); approveTx.reset(); createTx.reset(); revokeTx.reset(); setNotice(undefined);
    window.scrollTo({ top: 0 });
  };

  const showErrors = attempted[stage];
  const issues = stage < 4 ? ev.issues[stage] : [];
  const last = stage === STAGES.length - 1;

  return (
    <>
      <PageHeader title="Create a programme">
        Six short stages. Nothing is sent to the chain until the last one, and you can go back to any finished stage.
      </PageHeader>

      <div className="mb-8"><Stepper current={stage} reach={created ? STAGES.length - 1 : reach} onGo={go} /></div>

      <p role="status" aria-live="polite" className="sr-only">Stage {stage + 1} of {STAGES.length}: {STAGES[stage].title}</p>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-12" data-wizard data-stage={STAGES[stage].id}>
        <div className="flex min-w-0 flex-col gap-8">
          <h2 ref={heading} tabIndex={-1} className="heading text-[clamp(2rem,4.5vw,3rem)] outline-none" data-stage-title>
            <span className="tnum text-led-ink">{stage + 1}.</span> {STAGES[stage].title}
          </h2>

          {notice && <Note tone="warn" className="max-w-2xl">{notice}</Note>}

          {stage === 0 && <StageDetails draft={draft} builder={ev.builder} resolution={ev.builder.status === "pending" ? undefined : resolutions.get(normaliseQieName(draft.beneficiary) ?? "")} showErrors={showErrors} onChange={patch} onPreset={applyPreset} />}
          {stage === 1 && <StageCohort entries={draft.entries} ev={ev.cohort} resolutions={resolutions} showErrors={showErrors} onChange={(entries) => patch({ entries })} />}
          {stage === 2 && <StageConditions draft={draft} c={ev.conditions} showErrors={showErrors} chainNow={now || Date.now()} onChange={patch} />}
          {stage === 3 && <StageMilestones draft={draft} m={ev.milestones} rosterSize={ev.cohort.ok} showErrors={showErrors} onChange={patch} />}
          {stage === 4 && <StageReview draft={{ ...draft, ack }} ev={ev} readiness={readiness} balance={token.balance} allowance={allowance} termsKey={termsKey} onAck={(id, on) => setAckState({ key: termsKey, ack: { ...ack, [id]: on } })} />}
          {stage === 5 && (
            <StageFund ev={ev} approve={approveTx} create={createTx} revoke={revokeTx} approved={approved} approvedHere={approvedHere} balance={token.balance} lacksFunds={lacksFunds} canFund={canFund}
              onApprove={approve} onCreate={createProgramme} onRevoke={revoke} onRecheckCreate={recheckCreate} created={created} onRestart={restart} />
          )}

          {showErrors && issues.length > 0 && (
            <div ref={summary} tabIndex={-1} role="alert" className="max-w-2xl rounded-lg border-2 border-alarm bg-white p-4 text-sm outline-none" data-stage-issues>
              <p className="font-semibold text-alarm">Before you continue</p>
              <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-5">{issues.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          {stage === 4 && showErrors && !acknowledged(ev, ack) && (
            <div ref={summary} tabIndex={-1} role="alert" className="max-w-2xl rounded-lg border-2 border-alarm bg-white p-4 text-sm outline-none" data-stage-issues>
              <p className="font-semibold text-alarm">Before you continue</p>
              <p className="mt-1">Tick every acknowledgement above. Funding is permanent.</p>
            </div>
          )}
          {ev.waiting && stage < 2 && <p className="text-sm text-mid" aria-live="polite">Looking up QIE IDs…</p>}

          {!created && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-6" data-wizard-nav>
              <Button type="button" variant="quiet" onClick={() => go(stage - 1)} disabled={stage === 0 || busy} data-testid="back"><ArrowLeft aria-hidden /> Back</Button>
              {!last && <Button type="button" size="lg" onClick={next} disabled={busy} data-testid="next">{stage === 4 ? "Continue to funding" : "Continue"} <ArrowRight aria-hidden /></Button>}
            </div>
          )}
        </div>

        <Agreement draft={draft} ev={ev} />
      </div>
    </>
  );
}

function pick<T extends object, K extends keyof T>(o: T, keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) out[k] = o[k];
  return out;
}

