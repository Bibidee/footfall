"use client";
import { ArrowUpRight, Check, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { FixedPolicy } from "@/components/programme/FixedPolicy";
import { Addr } from "@/components/ui/addr";
import { CopyButton } from "@/components/ui/copy-button";
import { EXPLORER, chain, txUrl } from "@/lib/config";
import type { ProgramView } from "@/lib/data";
import { checkPolicyHash } from "@/lib/policy";
import { useWallet } from "@/lib/wallet";

/** The immutable terms, the policy hash with its recomputation, and where every part of the programme lives on the chain. */
export function PolicyTab({ v }: { v: ProgramView }) {
  const { read } = useWallet();
  const [token, setToken] = useState<Address>();
  useEffect(() => {
    let live = true;
    void read?.token().then((t) => { if (live) setToken(t); }).catch(() => undefined);
    return () => { live = false; };
  }, [read]);

  const check = useMemo(() => (read ? checkPolicyHash({ chainId: chain.id, contract: read.address, programId: v.id, terms: v.program.terms, roster: v.roster, stored: v.program.policyHash }) : undefined), [read, v]);
  const created = v.events.find((e) => e.name === "ProgramCreated");

  return (
    <div className="flex flex-col gap-12" data-policy>
      <section aria-labelledby="p-terms" className="flex flex-col gap-4">
        <div>
          <h2 id="p-terms" className="heading text-3xl md:text-4xl">Immutable terms</h2>
          <p className="mt-2 max-w-[66ch] text-sm text-mid">Stored in the contract when the programme was created. No one, including the funder and the authors of Footfall, can change them.</p>
        </div>
        <FixedPolicy v={v} hash={false} />
      </section>

      <section aria-labelledby="p-hash" className="flex flex-col gap-4">
        <h2 id="p-hash" className="heading text-3xl md:text-4xl">Policy hash</h2>
        <div className="plate flex flex-col gap-4 rounded-xl p-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 break-all font-mono text-[0.8125rem]" data-policy-hash>{v.program.policyHash}</p>
            <CopyButton value={v.program.policyHash} label="Copy hash" />
          </div>
          {check && (
            <p className="flex items-start gap-2 text-sm" data-policy-check={check.matches ? "match" : "mismatch"}>
              {check.matches
                ? <><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-go-ink" strokeWidth={3} /><span><b>Recomputed in this browser from the stored terms and the roster: it matches.</b> The hash is an identifier for exactly these terms on this chain and contract.</span></>
                : <><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-alarm" /><span className="text-alarm"><b>The recomputed hash does not match the stored one.</b> Recomputed: <span className="font-mono text-xs break-all">{check.recomputed}</span>. Do not rely on this programme until the difference is explained.</span></>}
            </p>
          )}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">How the hash is computed</summary>
            <p className="mt-2 max-w-[70ch] text-mid">
              <span className="font-mono text-xs">keccak256(abi.encode(chainId, footfallContract, programId, terms, roster))</span>, where <i>terms</i> is the funder, builder, start, end, repeat interval, minimum amount and both tiers, and <i>roster</i> is the cohort in the order it was supplied. The encoding is written out in <span className="font-mono text-xs">docs/POLICY_ENCODING.md</span> in the repository. The stored terms are authoritative; the hash only identifies them.
            </p>
          </details>
        </div>
      </section>

      <section aria-labelledby="p-refs" className="flex flex-col gap-4">
        <h2 id="p-refs" className="heading text-3xl md:text-4xl">Contract references</h2>
        <dl className="plate grid gap-x-8 gap-y-3 rounded-xl p-5 text-sm md:grid-cols-[auto_1fr]" data-refs>
          <dt className="text-mid">Network</dt><dd>{chain.name} (chain {chain.id})</dd>
          <dt className="text-mid">Footfall contract</dt><dd>{read ? <Addr a={read.address} full /> : "Not configured"}</dd>
          <dt className="text-mid">Settlement token</dt><dd>{token ? <Addr a={token} full /> : "Reading…"}</dd>
          <dt className="text-mid">Programme number</dt><dd className="tnum">#{v.id.toString()}</dd>
          <dt className="text-mid">Created in</dt>
          <dd>{created ? <a className="link inline-flex items-center gap-1" href={txUrl(created.tx)} target="_blank" rel="noreferrer">Transaction <ArrowUpRight className="size-3.5" aria-hidden /></a> : v.history.status === "loading" ? "Loading event history…" : "The creation event is not in the loaded history."}</dd>
          <dt className="text-mid">Source code</dt>
          <dd>{read ? <a className="link inline-flex items-center gap-1" href={`${EXPLORER}/address/${read.address}?tab=contract`} target="_blank" rel="noreferrer">Verified contract on the explorer <ArrowUpRight className="size-3.5" aria-hidden /></a> : "—"}</dd>
        </dl>
      </section>

      <section aria-labelledby="p-roster" className="flex flex-col gap-4">
        <h2 id="p-roster" className="heading text-3xl md:text-4xl">Roster, in the order it was supplied</h2>
        <ol className="plate grid gap-x-8 divide-y divide-rule rounded-xl md:grid-cols-2 md:divide-y-0" data-roster>
          {v.roster.map((a, i) => (
            <li key={a} className="flex items-baseline gap-3 px-5 py-2.5 md:border-b md:border-rule"><span className="tnum w-6 text-sm text-mid">{i + 1}</span><Addr a={a} full /></li>
          ))}
        </ol>
      </section>
    </div>
  );
}
