"use client";
import { FileUp, Pencil, Plus, Trash2, X, Check } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Note } from "@/components/ui/states";
import { Textarea } from "@/components/ui/textarea";
import { ENTRY_CAP, ROSTER_MAX, ROSTER_MIN, lineProblem, parseCsv, splitEntries, type CohortEvaluation, type Line } from "@/lib/cohort";
import { short } from "@/lib/format";
import type { NameResolution } from "@/lib/qieid";
import { cn } from "@/lib/utils";
import { Field } from "./Field";
import { ResolutionNote } from "./StageDetails";

const CSV_FILE_MAX = 200_000; // bytes; a cohort of 50 wallets is about 2 KB

function Status({ line }: { line: Line }) {
  const s = line.status;
  if (s.kind === "ok") return <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-go-ink"><Check aria-hidden className="size-4" strokeWidth={3} />Valid</span>;
  if (s.kind === "pending") return <span className="inline-flex items-center gap-1.5 text-sm text-mid"><span aria-hidden className="led motion-safe:animate-led-breathe" />Looking up…</span>;
  return <span className="text-sm text-alarm" data-problem>This {lineProblem(s)}.</span>;
}

export function StageCohort({ entries, ev, resolutions, showErrors, onChange }: {
  entries: string[]; ev: CohortEvaluation; resolutions: ReadonlyMap<string, NameResolution>; showErrors: boolean; onChange: (next: string[]) => void;
}) {
  const [one, setOne] = useState("");
  const [bulk, setBulk] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<{ tone: "plain" | "warn"; text: string }>();
  const file = useRef<HTMLInputElement>(null);

  const append = (more: string[], truncated: boolean, source: string) => {
    const room = Math.max(0, ENTRY_CAP - entries.length);
    const take = more.slice(0, room);
    onChange([...entries, ...take]);
    const cut = truncated || take.length < more.length;
    setNote({ tone: cut ? "warn" : "plain", text: `${take.length} ${take.length === 1 ? "entry" : "entries"} added from ${source}.${cut ? ` Only the first ${ENTRY_CAP} entries are kept. A cohort never needs more than ${ROSTER_MAX}.` : ""}` });
  };

  const addOne = () => {
    const { entries: e, truncated } = splitEntries(one);
    if (e.length === 0) return;
    append(e, truncated, "the field");
    setOne("");
  };
  const addBulk = () => {
    const { entries: e, truncated } = splitEntries(bulk);
    if (e.length === 0) return;
    append(e, truncated, "the pasted list");
    setBulk("");
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > CSV_FILE_MAX) { setNote({ tone: "warn", text: "That file is larger than 200 KB, which is far more than a cohort needs. Use a file with just the wallet column." }); return; }
    try {
      const r = parseCsv(await f.text());
      if (r.problem) { setNote({ tone: "warn", text: r.problem }); return; }
      append(r.entries, r.truncated, `${f.name.slice(0, 60)}${r.column ? ` (column “${r.column}”)` : ""}`);
    } catch {
      setNote({ tone: "warn", text: "That file could not be read as text." });
    }
  };
  const remove = (i: number) => { onChange(entries.filter((_, k) => k !== i)); setNote({ tone: "plain", text: `Removed line ${i + 1}.` }); if (editing === i) setEditing(null); };
  const save = (i: number) => {
    const { entries: e } = splitEntries(draft);
    onChange(entries.flatMap((x, k) => (k === i ? e : [x])));
    setEditing(null);
  };

  const needMore = ev.size === "few";
  const countText = `${ev.ok} valid${ev.problems ? ` · ${ev.problems} to fix` : ""}${ev.pending ? ` · ${ev.pending} looking up` : ""}`;

  return (
    <div className="flex flex-col gap-8">
      <Note tone="warn">
        <p className="font-semibold">The cohort is fixed when you fund.</p>
        <p className="mt-1">After the programme is created, the contract cannot add, remove or replace a wallet. Listing an address does <b>not</b> prove that the merchant agreed or that the wallet belongs to them: Footfall cannot check either. Get each merchant&apos;s agreement outside the chain first.</p>
      </Note>

      <section aria-labelledby="add" className="flex flex-col gap-5">
        <h3 id="add" className="heading text-3xl">Add merchant wallets</h3>
        <div className="grid gap-6 lg:grid-cols-2">
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); addOne(); }}>
            <Field id="one" label="One wallet" hint="A wallet address or a QIE ID such as shop.qie. Press Enter to add.">
              <div className="flex gap-2">
                <Input id="one" name="one-wallet" className="font-mono text-[0.8125rem]" placeholder="0x…  or  name.qie" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                  value={one} onChange={(e) => setOne(e.target.value)} aria-describedby="one-msg" data-testid="roster-one" />
                <Button type="submit" variant="outline" disabled={one.trim() === ""} className="shrink-0"><Plus aria-hidden /> Add</Button>
              </div>
            </Field>
          </form>
          <div className="flex flex-col gap-3">
            <Field id="bulk" label="Paste a list" hint="One per line, or separated by spaces, commas or semicolons.">
              <Textarea id="bulk" name="bulk-wallets" className="min-h-28 font-mono text-[0.8125rem]" placeholder={"0x…\n0x…\nshop.qie"} spellCheck={false} autoComplete="off" autoCapitalize="none" autoCorrect="off"
                value={bulk} onChange={(e) => setBulk(e.target.value)} aria-describedby="bulk-msg" data-testid="roster-bulk" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" disabled={bulk.trim() === ""} onClick={addBulk}><Plus aria-hidden /> Add the list</Button>
              <Button type="button" variant="quiet" size="sm" onClick={() => file.current?.click()}><FileUp aria-hidden /> Import a CSV file</Button>
              <input ref={file} type="file" accept=".csv,text/csv,text/plain" className="sr-only" tabIndex={-1} aria-label="Import wallets from a CSV file" data-testid="roster-file"
                onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <p className="text-xs text-mid">A CSV file is read as plain text in your browser and never sent anywhere. One column is used: the one headed address, wallet or QIE ID, or the first column that holds a wallet.</p>
          </div>
        </div>
        <p role="status" aria-live="polite" className={cn("min-h-5 text-sm", note?.tone === "warn" ? "text-alarm" : "text-mid")} data-roster-note>{note?.text}</p>
      </section>

      <section aria-labelledby="list" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h3 id="list" className="heading text-3xl">Cohort</h3>
          <p className="tnum text-sm" aria-live="polite" data-roster-count>
            <b>{countText}</b> <span className="text-mid">· the contract needs {ROSTER_MIN} to {ROSTER_MAX}</span>
          </p>
        </div>

        {entries.length === 0 ? (
          <div className="plate rounded-xl p-6 text-mid" data-roster-empty>
            <p className="font-semibold text-ink">No wallets yet.</p>
            <p className="mt-1 max-w-[56ch]">Add the wallets of the merchants you want enrolled, one at a time, pasted as a list or from a file. {showErrors && "A programme needs at least 3."}</p>
          </div>
        ) : (
          <>
            <ol className="flex flex-col divide-y divide-rule plate rounded-xl" data-roster>
              {ev.lines.map((l, i) => {
                const name = l.status.kind === "ok" ? l.status.name : undefined;
                const res = name ? resolutions.get(name) : undefined;
                const isEditing = editing === i;
                return (
                  <li key={i} className={cn("flex flex-col gap-2 p-3.5 md:flex-row md:items-start md:gap-4", l.status.kind !== "ok" && l.status.kind !== "pending" && "bg-white")} data-line={l.n} data-kind={l.status.kind}>
                    <span className="tnum w-8 shrink-0 pt-2 text-sm text-mid">{l.n}</span>
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); save(i); }}>
                          <Input autoFocus aria-label={`Correct line ${l.n}`} className="font-mono text-[0.8125rem]" value={draft} onChange={(e) => setDraft(e.target.value.trim())} spellCheck={false} autoCapitalize="none" autoComplete="off"
                            onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }} />
                          <Button type="submit" size="icon-sm" aria-label={`Save line ${l.n}`}><Check aria-hidden /></Button>
                          <Button type="button" size="icon-sm" variant="quiet" aria-label="Cancel the correction" onClick={() => setEditing(null)}><X aria-hidden /></Button>
                        </form>
                      ) : (
                        <>
                          <p translate="no" className="break-all font-mono text-[0.8125rem] leading-relaxed">
                            <span className="hidden md:inline">{l.raw}</span><span className="md:hidden">{/^0x/i.test(l.raw) ? short(l.raw) : l.raw}</span>
                          </p>
                          <div className="mt-1"><Status line={l} /></div>
                          {name && <p className="mt-1 text-sm" data-line-resolution><ResolutionNote r={res} /></p>}
                        </>
                      )}
                    </div>
                    {!isEditing && (
                      <div className="flex shrink-0 gap-1.5 md:pt-0.5">
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Correct line ${l.n}`} onClick={() => { setEditing(i); setDraft(l.raw); }}><Pencil aria-hidden /></Button>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove line ${l.n}`} onClick={() => remove(i)}><Trash2 aria-hidden /></Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={cn("text-sm", needMore ? "text-mid" : ev.size === "many" ? "text-alarm" : "text-mid")}>
                {ev.size === "many" ? `The contract accepts at most ${ROSTER_MAX} wallets. Remove ${ev.ok - ROSTER_MAX}.` : needMore ? `Add ${ROSTER_MIN - ev.ok} more valid wallet${ROSTER_MIN - ev.ok === 1 ? "" : "s"} to reach the minimum of ${ROSTER_MIN}.` : "The size is within what the contract accepts."}
              </p>
              <Button type="button" variant="quiet" size="sm" onClick={() => { onChange([]); setNote({ tone: "plain", text: "Cleared the list." }); }}><Trash2 aria-hidden /> Clear the list</Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
