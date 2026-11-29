"use client";
import { Check, Minus, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chain } from "@/lib/config";
import { loadState } from "@/lib/data";
import { compareWithChain, verifyReportFile, type FileCheck } from "@/lib/report";
import { useWallet } from "@/lib/wallet";

const MAX_BYTES = 5_000_000;
const OUTCOME = { pass: "Passed", fail: "Failed", "not-performed": "Not performed" } as const;

/**
 * Checks an evidence file somebody has sent you, in this browser, without trusting the page that made it. It recomputes the policy hash
 * from the terms and roster the file itself contains, adds up the money, and (on request) compares the file with what the contract
 * stores now. The file is never uploaded: it is read here and shown as text, never as markup.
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
    setParsed(r.checks.every((c) => c.outcome === "pass") ? r.report : undefined);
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
    const r = parsed as { programme: { id: string } };
    let chk: FileCheck[];
    try {
      const s = await loadState(read, BigInt(r.programme.id));
      chk = compareWithChain(parsed, { terms: s.program.terms, roster: s.roster, policyHash: s.program.policyHash, chainId: chain.id, contract: read.address, programId: s.id });
    } catch {
      chk = compareWithChain(parsed, undefined);
    }
    setChecks((prev) => [...(prev ?? []).filter((c) => c.id !== "chain"), ...chk]);
    setComparing(false);
  };

  const all = checks && checks.length > 0 && checks.every((c) => c.outcome === "pass");
  const chainDone = checks?.some((c) => c.id === "chain");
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
        {all && <Button variant="outline" onClick={() => void compare()} disabled={comparing || !read || !parsed} data-testid="evidence-compare">{comparing ? "Reading the chain…" : chainDone ? "Compare with the chain again" : "Compare with the chain"}</Button>}
      </div>
      {problem && <p role="alert" className="text-sm text-alarm">{problem}</p>}

      {checks && (
        <div className="flex flex-col gap-3" data-file-checks aria-live="polite">
          <ul className="plate divide-y divide-rule rounded-xl text-sm">
            {checks.map((c) => (
              <li key={c.id} className="grid gap-x-4 gap-y-1 px-4 py-3 md:grid-cols-[auto_1fr]" data-check-id={c.id} data-outcome={c.outcome}>
                <span className="flex items-center gap-2 font-semibold">
                  {c.outcome === "pass" ? <Check aria-hidden className="size-4 text-go-ink" strokeWidth={3} /> : c.outcome === "fail" ? <X aria-hidden className="size-4 text-alarm" strokeWidth={3} /> : <Minus aria-hidden className="size-4 text-mid" />}
                  <span className={c.outcome === "fail" ? "text-alarm" : undefined}>{OUTCOME[c.outcome]}</span>
                </span>
                <span><b>{c.label}.</b> <span className="text-mid">{c.detail}</span></span>
              </li>
            ))}
          </ul>
          <p className="max-w-[72ch] text-sm text-mid" data-file-verdict>
            {all
              ? chainDone
                ? "Every check passed and the file agrees with the chain. That shows the file is what the contract stores and is consistent with itself; it does not show anything the contract does not."
                : "Every check on the file itself passed: it is a well-formed evidence file and its hash and money are consistent. That is not yet a comparison with the chain."
              : "At least one check did not pass. Do not rely on this file until the difference is explained."}
          </p>
        </div>
      )}
    </div>
  );
}
