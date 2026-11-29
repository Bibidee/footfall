"use client";
import { Check, Minus, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chain } from "@/lib/config";
import { loadState } from "@/lib/data";
import { CATEGORY_LABEL, OUTCOME_LABEL, checkAgainstChain, isGood, verdictOf, verifyReportFile, type Category, type EvidenceChain, type FileCheck } from "@/lib/report";
import { useWallet } from "@/lib/wallet";

const MAX_BYTES = 5_000_000;

/**
 * Checks an evidence file somebody has sent you, in this browser, without trusting the page that made it. On its own it can show that the
 * file is well formed and agrees with itself (its hash recomputes from its own terms, its money adds up). Compared with the chain it can
 * show more, category by category, and each line says how far it went: verified, internally consistent, mismatch, not checked, unavailable
 * or incomplete. The file is never uploaded: it is read here and shown as text, never as markup.
 */
export function FileChecker() {
  const { read } = useWallet();
  const [text, setText] = useState("");
  const [checks, setChecks] = useState<FileCheck[]>();
  const [parsed, setParsed] = useState<unknown>();
  const [comparing, setComparing] = useState(false);
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  const run = (body: string) => {
    setProblem(undefined);
    if (body.length > MAX_BYTES) { setChecks(undefined); setProblem("That is larger than 5 MB. An evidence file is a few kilobytes; this is not one."); return; }
    const r = verifyReportFile(body);
    setChecks(r.checks);
    setParsed(r.ok ? r.report : undefined);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_BYTES) { setChecks(undefined); setParsed(undefined); setProblem("That file is larger than 5 MB. An evidence file is a few kilobytes; this is not one."); return; }
    const body = await f.text();
    setText(body);
    run(body);
  };

  const compare = async () => {
    if (!read || !parsed) return;
    setComparing(true);
    const reader: EvidenceChain = {
      contract: read.address,
      stateAt: (id, blockNumber) => loadState(read, id, { blockNumber, attempts: 2 }),
      receipt: async (hash) => {
        // The raw JSON-RPC answer: `null` means the node knows no such transaction; an error means it could not be asked.
        const r = (await read.publicClient.request({ method: "eth_getTransactionReceipt", params: [hash] } as never)) as null | { status?: string; blockNumber: string; logs: { address: string; topics: string[]; data: string }[] };
        if (!r) return undefined;
        return { status: r.status === "0x1" ? "success" : "reverted", blockNumber: BigInt(r.blockNumber), logs: r.logs.map((l) => ({ address: l.address, topics: l.topics as `0x${string}`[], data: l.data as `0x${string}` })) };
      },
    };
    let chk: FileCheck[];
    try { chk = await checkAgainstChain(parsed, reader); } catch { chk = [{ id: "chain", category: "B", label: "Terms, roster and policy hash agree with the chain", outcome: "unavailable", detail: "The chain could not be read, so the file was not compared with it.", onChain: true }]; }
    setChecks((prev) => [...(prev ?? []).filter((c) => !c.onChain), ...chk]);
    setComparing(false);
  };

  const fileOk = !!checks && checks.length > 0 && checks.filter((c) => !c.onChain && c.category !== "F").every((c) => isGood(c.outcome)) && !checks.some((c) => c.outcome === "mismatch");
  const chainDone = !!checks?.some((c) => c.onChain);
  const verdict = checks ? verdictOf(checks) : undefined;
  const groups = (Object.keys(CATEGORY_LABEL) as Category[]).map((k) => ({ k, items: (checks ?? []).filter((c) => c.category === k) })).filter((g) => g.items.length > 0);
  return (
    <div className="flex flex-col gap-5" data-file-checker>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="evidence-file">Choose an evidence file (.json)</Label>
          <input ref={input} id="evidence-file" data-testid="evidence-file" type="file" accept=".json,application/json" onChange={(e) => void onFile(e.target.files?.[0])} className="max-w-full text-sm file:mr-3 file:min-h-10 file:rounded-full file:border-2 file:border-ink file:bg-white file:px-4 file:font-semibold" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="evidence-text">or paste its text</Label>
        <Textarea id="evidence-text" data-testid="evidence-text" rows={6} spellCheck={false} className="font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"schema":"footfall.evidence/1", …}' />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => run(text)} disabled={!text.trim()} data-testid="evidence-check">Check this file</Button>
        {fileOk && <Button variant="outline" onClick={() => void compare()} disabled={comparing || !read || !parsed} data-testid="evidence-compare">{comparing ? "Reading the chain…" : chainDone ? "Compare with the chain again" : "Compare with the chain"}</Button>}
      </div>
      {problem && <p role="alert" className="text-sm text-alarm">{problem}</p>}

      {checks && (
        <div className="flex flex-col gap-3" data-file-checks aria-live="polite">
          {groups.map((g) => (
            <section key={g.k} aria-label={CATEGORY_LABEL[g.k]} data-check-category={g.k} className="flex flex-col gap-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-mid">{g.k}. {CATEGORY_LABEL[g.k]}</h3>
              <ul className="plate divide-y divide-rule rounded-xl text-sm">
                {g.items.map((c) => (
                  <li key={c.id} className="grid gap-x-4 gap-y-1 px-4 py-3 md:grid-cols-[11rem_1fr]" data-check-id={c.id} data-outcome={c.outcome}>
                    <span className="flex items-center gap-2 font-semibold">
                      {isGood(c.outcome) ? <Check aria-hidden className="size-4 text-go-ink" strokeWidth={3} /> : c.outcome === "mismatch" ? <X aria-hidden className="size-4 text-alarm" strokeWidth={3} /> : <Minus aria-hidden className="size-4 text-mid" />}
                      <span className={c.outcome === "mismatch" ? "text-alarm" : undefined}>{OUTCOME_LABEL[c.outcome]}</span>
                    </span>
                    <span><b>{c.label}.</b> <span className="text-mid">{c.detail}</span></span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="max-w-[72ch] text-sm text-mid" data-file-verdict data-tone={verdict?.tone}>{verdict?.text}</p>
        </div>
      )}
    </div>
  );
}
