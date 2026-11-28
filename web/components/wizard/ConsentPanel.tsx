"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Textarea } from "@/components/ui/textarea";
import { useChainClock } from "@/lib/clock";
import { FOOTFALL_ADDRESS, chain } from "@/lib/config";
import { short } from "@/lib/format";
import { useWallet } from "@/lib/wallet";
import type { Evaluation } from "@/lib/wizard";
import type { ConsentRequest, ConsentStatus } from "@/lib/consent";

type Lib = typeof import("@/lib/consent");
type Row = { merchant: string; status: ConsentStatus["kind"] | "unmatched" | "no-request"; note: string };

const randomNonce = () => `0x${Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("")}` as const;

const WORDS: Record<Row["status"], string> = {
  valid: "Signed: valid for these exact terms",
  expired: "Expired",
  "not-in-roster": "Not in this roster",
  "wrong-signer": "Signature does not match this wallet and these terms",
  "bad-signature": "Not a readable signature",
  unmatched: "Not one of the requests prepared here",
  "no-request": "No request prepared for this wallet",
};

/**
 * Optional, off-chain evidence that merchants saw these exact terms and agreed. The funder sends each merchant a link; the merchant signs with
 * their wallet; the funder pastes the answers back here to check them. Nothing is stored and the contract does not see any of it.
 */
export function ConsentPanel({ ev, termsKey }: { ev: Evaluation; termsKey: string }) {
  const w = useWallet();
  const chainNow = useChainClock();
  const [lib, setLib] = useState<Lib>();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>();
  useEffect(() => { let live = true; void import("@/lib/consent").then((m) => { if (live) setLib(m); }); return () => { live = false; }; }, []);

  const call = ev.call;
  const issued = useMemo(() => {
    if (!lib || !call || !w.account || !FOOTFALL_ADDRESS) return undefined;
    const proposal = {
      chainId: chain.id, contract: FOOTFALL_ADDRESS, funder: w.account, beneficiary: call.policy.beneficiary,
      start: call.policy.start, end: call.policy.end, minGap: call.policy.minGap, minAmount: call.policy.minAmount,
      threshold1: call.tiers[0].threshold, amount1: call.tiers[0].amount, threshold2: call.tiers[1].threshold, amount2: call.tiers[1].amount, roster: call.roster,
    };
    const expiry = Math.floor(chainNow() / 1000) + 7 * 86_400;
    const requests: ConsentRequest[] = call.roster.map((merchant) => ({ merchant, nonce: randomNonce(), expiry, proposal }));
    return { proposal, requests };
    // The requests belong to these exact terms and this funder: change either and they are made again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, termsKey, w.account]);

  const link = (r: ConsentRequest) => `${window.location.origin}/consent#${lib!.encodeRequest(r)}`;

  async function check() {
    if (!lib || !issued) return;
    const nowSec = Math.floor(chainNow() / 1000);
    const parsed = lib.parseResponses(text);
    const out: Row[] = [];
    for (const p of parsed) {
      if (!p.response) { out.push({ merchant: `line ${p.line}`, status: "bad-signature", note: `Line ${p.line} ${p.problem}.` }); continue; }
      const req = issued.requests.find((r) => r.merchant.toLowerCase() === p.response!.merchant.toLowerCase());
      if (!req) { out.push({ merchant: short(p.response.merchant), status: "no-request", note: "" }); continue; }
      if (req.nonce.toLowerCase() !== p.response.nonce.toLowerCase() || req.expiry !== p.response.expiry) { out.push({ merchant: short(p.response.merchant), status: "unmatched", note: "The nonce or expiry is not the one issued here for this wallet." }); continue; }
      const s = await lib.verifyConsent(issued.proposal, p.response, nowSec);
      out.push({ merchant: short(p.response.merchant), status: s.kind, note: "" });
    }
    setRows(out);
  }

  const valid = rows ? new Set(rows.filter((r) => r.status === "valid").map((r) => r.merchant)).size : 0;
  const all = issued?.requests.map((r) => `${r.merchant}  ${link(r)}`).join("\n") ?? "";

  return (
    <div className="plate flex flex-col gap-4 rounded-xl p-5" data-consent-panel>
      <div>
        <h4 className="heading text-2xl">Merchant consent (optional)</h4>
        <p className="mt-1 max-w-[70ch] text-sm text-mid">
          Listing a wallet does not show the merchant agreed. You can ask each one to <b className="text-ink">sign</b> these exact terms with their wallet and check the answers here. It is <b className="text-ink">off-chain evidence</b>: the contract does not verify it, nothing is stored by Footfall, and it does not prove who the signer is. Signatures from smart-contract wallets (such as a multisig) cannot be checked this way.
        </p>
      </div>
      {!w.account ? (
        <p className="text-sm text-mid">Connect your wallet first: the funder&apos;s address is part of what each merchant signs.</p>
      ) : !issued ? (
        <p className="text-sm text-mid">Preparing the requests…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton value={all} label="Copy all consent links" variant="outline" />
            <span className="text-xs text-mid">One link per merchant, valid for 7 days. They are made again if you change any term.</span>
          </div>
          <ol className="flex max-h-48 flex-col divide-y divide-rule overflow-y-auto rounded-lg border border-rule bg-white text-sm" tabIndex={0} aria-label="Consent links, one per merchant" data-consent-links>
            {issued.requests.map((r, i) => (
              <li key={r.merchant} data-consent-link={link(r)} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"><span className="flex items-baseline gap-3"><span className="tnum w-6 text-mid">{i + 1}</span><span translate="no" className="font-mono text-xs">{short(r.merchant)}</span></span><CopyButton value={link(r)} label="Copy link" variant="ghost" /></li>
            ))}
          </ol>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Paste the responses, one per line
            <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-24 font-mono text-xs" spellCheck={false} autoComplete="off" placeholder='{"merchant":"0x…","nonce":"0x…","expiry":…,"signature":"0x…"}' data-testid="consent-paste" />
          </label>
          <div><Button type="button" variant="outline" size="sm" onClick={() => void check()} disabled={text.trim() === ""} data-testid="consent-check">Check the responses</Button></div>
          {rows && (
            <div className="flex flex-col gap-2" aria-live="polite" data-consent-results>
              <p className="text-sm"><b>{valid} of {issued.requests.length}</b> merchants have signed these exact terms.</p>
              <ul className="flex flex-col gap-1 text-sm">
                {rows.map((r, i) => (
                  <li key={i} className="flex items-start gap-2" data-consent-row={r.status}>
                    {r.status === "valid" ? <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-go-ink" strokeWidth={3} /> : <X aria-hidden className="mt-0.5 size-4 shrink-0 text-alarm" />}
                    <span><span translate="no" className="font-mono text-xs">{r.merchant}</span> · {WORDS[r.status]}{r.note ? `. ${r.note}` : ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
