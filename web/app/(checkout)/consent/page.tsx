"use client";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Addr } from "@/components/ui/addr";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ErrorPanel, Note } from "@/components/ui/states";
import { TOKEN_SYMBOL, chain } from "@/lib/config";
import { CONSENT_TYPES, consentTypedData, decodeRequest, encodeResponse, proposalHash, type ConsentRequest } from "@/lib/consent";
import { fmtAmount, fmtDuration, fmtStamp } from "@/lib/format";
import { useWallet } from "@/lib/wallet";

/**
 * A merchant is asked to agree, with their wallet, to be listed in one specific proposed programme. Everything the signature binds is
 * shown first. The request travels in the link's fragment (which a browser never sends to a server) and the answer goes back to the
 * funder by whatever channel they choose: Footfall stores nothing.
 */
export default function Consent() {
  const w = useWallet();
  const [raw, setRaw] = useState<string>();
  const [response, setResponse] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    const read = () => setRaw(window.location.hash.replace(/^#/, ""));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (raw === undefined) return null;
  const decoded = decodeRequest(raw);
  if (!decoded.ok) return <ErrorPanel level={1} title="This consent link does not work">{decoded.why} Ask the funder to send it again.</ErrorPanel>;
  const req: ConsentRequest = decoded.request;
  const p = req.proposal;
  const me = w.account?.toLowerCase();
  // The account is known a moment before the wallet half of the page has loaded; until then there is nothing to sign with.
  const ready = !!w.write?.walletClient;
  const isMe = !!me && me === req.merchant.toLowerCase();
  const wrongChain = p.chainId !== chain.id;
  const nowSec = Math.floor(Date.now() / 1000);
  const expired = req.expiry <= nowSec;
  const position = p.roster.findIndex((a) => a.toLowerCase() === req.merchant.toLowerCase()) + 1;

  async function sign() {
    if (!w.write?.walletClient || !w.account) return;
    setBusy(true); setProblem(undefined);
    try {
      await w.assertCurrent();
      const td = consentTypedData(req);
      const signature = await w.write.walletClient.signTypedData({ account: w.account, domain: td.domain, types: CONSENT_TYPES, primaryType: td.primaryType, message: td.message });
      setResponse(encodeResponse({ merchant: req.merchant, nonce: req.nonce, expiry: req.expiry, signature }));
    } catch (e) {
      const code = (e as { code?: number }).code;
      setProblem(code === 4001 || /rejected|denied/i.test(String((e as Error).message)) ? "You declined to sign, so nothing was signed or sent." : (e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6" data-consent>
      <header className="flex flex-col gap-3">
        <p className="silk">Merchant consent</p>
        <h1 className="heading text-[clamp(2.25rem,6vw,3.5rem)]">Agree to be listed in this programme?</h1>
        <p className="text-lg text-mid">A funder proposes to enrol <Addr a={req.merchant} /> as merchant {position} of {p.roster.length} in a Footfall programme. Read the terms. If you agree, sign with this wallet.</p>
      </header>

      <dl className="plate grid gap-x-8 gap-y-2.5 rounded-xl p-5 text-sm md:grid-cols-[auto_1fr]" data-consent-terms>
        <dt className="text-mid">Network</dt><dd>{p.chainId === chain.id ? `${chain.name} (chain ${p.chainId})` : `Chain ${p.chainId}`}</dd>
        <dt className="text-mid">Footfall contract</dt><dd><Addr a={p.contract} full /></dd>
        <dt className="text-mid">Funder</dt><dd><Addr a={p.funder} full /></dd>
        <dt className="text-mid">Builder (paid if the cohort activates)</dt><dd><Addr a={p.beneficiary} full /></dd>
        <dt className="text-mid">Window</dt><dd>{fmtStamp(Number(p.start))} to {fmtStamp(Number(p.end))}</dd>
        <dt className="text-mid">A wallet activates when</dt><dd>Two invoices it created are paid, each at least {fmtAmount(p.minAmount)}, the second at least {fmtDuration(Number(p.minGap))} after the first</dd>
        <dt className="text-mid">Rewards</dt><dd>{fmtAmount(p.amount1)} at {p.threshold1} activated wallets, {fmtAmount(p.amount2)} more at {p.threshold2}, out of {p.roster.length} enrolled</dd>
        <dt className="text-mid">Cohort</dt><dd>{p.roster.length} wallets, fixed once funded, listed publicly</dd>
        <dt className="text-mid">Proposal identifier</dt><dd className="break-all font-mono text-xs">{proposalHash(p)}</dd>
        <dt className="text-mid">Valid until</dt><dd>{fmtStamp(req.expiry)}{expired ? " (expired)" : ""}</dd>
      </dl>

      <Note>
        <p className="font-semibold">What signing means</p>
        <ul className="mt-1 list-disc pl-5">
          <li>You have seen these exact terms, and you agree to be one of the enrolled merchants, with your wallet address and your payment amounts public on-chain.</li>
          <li>Signing moves no money, enrols no one and gives no one access to your wallet. It is a message, bound to this proposal, this contract and this network.</li>
          <li>It is <b>off-chain</b> evidence. The Footfall contract does not check it, and cannot enforce it. Footfall stores nothing: you send the response to the funder yourself.</li>
          <li>It does not prove you are a particular business, and it says nothing about anyone else&apos;s wallet.</li>
        </ul>
      </Note>

      {expired && <Note tone="warn">This request has expired. Ask the funder for a new one.</Note>}
      {wrongChain && <Note tone="warn">This request is for chain {p.chainId}, but this site is on {chain.name} (chain {chain.id}). Do not sign it here.</Note>}
      {!w.account && !expired && !wrongChain && <Button size="lg" onClick={() => void w.connect()} data-testid="consent-connect">Connect the wallet that is enrolled</Button>}
      {w.account && !isMe && !expired && !wrongChain && <Note tone="warn">This request is for <Addr a={req.merchant} />, but you are connected with <Addr a={w.account} />. Switch to the invited wallet in your wallet app.</Note>}
      {w.account && w.wrongChain && !expired && <Note tone="warn">Your wallet is on another network. <button type="button" className="link" onClick={w.switchChain}>Switch to {chain.name}</button></Note>}
      {isMe && !expired && !wrongChain && !w.wrongChain && !response && (
        <div className="flex flex-col gap-3">
          <Button size="lg" onClick={() => void sign()} disabled={busy || !ready} data-testid="consent-sign">{busy ? "Confirm in your wallet…" : !ready ? "Preparing your wallet…" : "I agree. Sign with this wallet"}</Button>
          {problem && <p role="alert" className="text-sm text-alarm">{problem}</p>}
        </div>
      )}
      {response && (
        <section className="plate flex flex-col gap-3 rounded-xl p-5" data-consent-response aria-live="polite">
          <p className="flex items-center gap-2 font-semibold"><Check aria-hidden className="size-5 text-go-ink" strokeWidth={3} /> Signed. Nothing has been sent anywhere.</p>
          <p className="text-sm text-mid">Send this response to the funder. They paste it into their review to check it against the proposal.</p>
          <p className="break-all rounded-lg bg-sunk p-3 font-mono text-xs shadow-well" data-consent-text>{response}</p>
          <div><CopyButton value={response} label="Copy response" variant="outline" /></div>
          <p className="text-xs text-mid">{TOKEN_SYMBOL} is not involved in this step.</p>
        </section>
      )}
    </div>
  );
}
