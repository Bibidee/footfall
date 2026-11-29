import type { Metadata } from "next";
import Link from "next/link";
import { SolvencyCard } from "@/components/programme/SolvencyCard";
import { NetCheckCard } from "@/components/shell/NetCheckCard";
import { RpcCard } from "@/components/shell/RpcCard";
import { PageHeader } from "@/components/shell/PageHeader";
import { EXPLORER, FOOTFALL_ADDRESS, REPO_URL, chain } from "@/lib/config";

export const metadata: Metadata = { title: "Security and trust assumptions" };

const ENFORCED = [
  "The terms and the merchant roster are fixed when a programme is funded. Nobody, including the funder, can change them.",
  "The whole grant is deposited in one transaction and the contract checks the exact amount that arrived.",
  "An invoice can be created only by an enrolled merchant, and paid only by a wallet that is not the merchant, the funder, the builder or on the roster.",
  "A wallet activates only when two of its invoices were paid, each at or above the minimum, the second at least the repeat interval after the first, inside the window.",
  "A reward tier can be released only after enough wallets have activated, and only to the builder fixed at creation. An unearned tier can go back only to the funder fixed at creation, and only after the end.",
  "There is no owner, administrator, pause switch or upgrade path between the evidence and the payout.",
];
const NOT = [
  "That a wallet is a unique person or business, that a payment was a real sale, or that demand is organic.",
  "That payer and merchant are independent: a merchant can pay itself through another wallet, funds can be reimbursed off chain, and the same money can be reused. The integrity view shows what is observable; it cannot prove the absence of collusion.",
  "That a merchant consented to being listed. Submitting an address does not establish consent or ownership of it.",
  "That a bug cannot exist. The contract is not independently audited and cannot be patched; a defect would need a new deployment.",
];

const TRUST: [string, string, string][] = [
  ["QIE chain", "Produces blocks with honest timestamps within seconds.", "Window and interval boundaries shift by that error; nothing else."],
  ["Footfall contract", "Behaves as reviewed.", "Funds at risk. Not upgradeable."],
  ["QUSDC token", "Behaves like a plain ERC-20.", "Its burn function takes tokens from any address without an allowance, and its administrator (one externally owned account, read from the chain on 28 Nov 2026) can give that power to any address at any time. Today it is held only by a vault that burns just its caller's own tokens. Footfall cannot prevent a change."],
  ["QIE RPC endpoint", "Answers reads truthfully and relays transactions.", "The page could show false state. A transaction is simulated against the same endpoint before it is sent and the wallet shows what it signs; check important transactions on the explorer."],
  ["Explorer log index", "Answers log queries.", "Only the activity list, transaction links and extra-payment marks can mislead. Balances, tiers and activations come from contract state."],
  ["QIE ID lookup", "Answers reverse lookups truthfully.", "At worst a wrong label beside an address. An address is always shown with its name and a name is never used for a decision."],
  ["Hosting", "Serves the build that was shipped.", "A hostile host could serve a hostile build. The source is public and the build reproduces; verify the contract on the explorer rather than trusting this page."],
  ["Your wallet", "Signs what it shows.", "Out of scope. In-app testing inside QIE Wallet has not been done."],
];

export default function Security() {
  const contract = FOOTFALL_ADDRESS ? `${EXPLORER}/address/${FOOTFALL_ADDRESS}` : undefined;
  return (
    <>
      <PageHeader title="Security and trust assumptions">
        What the contract guarantees, what it does not, who you have to trust, and the live state of the escrow. Written to be read before depositing anything.
      </PageHeader>

      <div className="flex flex-col gap-12">
        <section aria-labelledby="deposit" className="plate flex flex-col gap-3 rounded-xl p-6">
          <h2 id="deposit" className="heading text-3xl">Keep deposits small until the contract is independently reviewed</h2>
          <p className="max-w-[70ch]">
            Footfall has been tested hard by its authors (a differential fuzz test against a reference model, mutation testing, full coverage, static analysis; see the evidence in the repository) but it has <b>not</b> been audited by an independent party, and its settlement token&apos;s administrator, one externally owned account, can give any address the power to burn escrowed tokens. Use pilot-sized amounts you can afford to lose.
          </p>
        </section>

        <section aria-labelledby="config" className="flex flex-col gap-4">
          <h2 id="config" className="heading text-3xl">This build, checked live</h2>
          <p className="max-w-[70ch] text-sm text-mid">Whether the RPC, the contract and the settlement token this page uses are the ones it says they are, read from the chain just now. A mismatch is shown as a failure on every page.</p>
          <NetCheckCard />
        </section>

        <section aria-labelledby="nodes" className="flex flex-col gap-4">
          <h2 id="nodes" className="heading text-3xl">The nodes this page reads from</h2>
          <p className="max-w-[70ch] text-sm text-mid">Every read goes to the configured node first and to the fallbacks only if it does not answer. A node must be on the right chain and keep up with the others before it is believed. Asked now, all of them, for the same block.</p>
          <RpcCard />
        </section>

        <section aria-labelledby="live" className="flex flex-col gap-4">
          <h2 id="live" className="heading text-3xl">The escrow, live</h2>
          <SolvencyCard />
        </section>

        <div className="grid gap-8 lg:grid-cols-2">
          <section aria-labelledby="enforced" className="flex flex-col gap-4">
            <h2 id="enforced" className="heading text-3xl">What the contract enforces</h2>
            <ul className="flex flex-col gap-3">{ENFORCED.map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="led mt-[0.4375rem]" data-kind="go" /><span>{t}</span></li>)}</ul>
          </section>
          <section aria-labelledby="not" className="flex flex-col gap-4">
            <h2 id="not" className="heading text-3xl">What it does not prove</h2>
            <ul className="flex flex-col gap-3">{NOT.map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mark mt-1" data-mark="enrolled" /><span className="text-mid">{t}</span></li>)}</ul>
          </section>
        </div>

        <section aria-labelledby="trust" className="flex flex-col gap-4">
          <h2 id="trust" className="heading text-3xl">Who you have to trust</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
              <caption className="sr-only">Trust assumptions and what a failure of each would mean</caption>
              <thead><tr className="border-b border-ink/70 text-mid"><th scope="col" className="pr-4 pb-2 font-medium">Component</th><th scope="col" className="pr-4 pb-2 font-medium">Assumed</th><th scope="col" className="pb-2 font-medium">If it misbehaves</th></tr></thead>
              <tbody>{TRUST.map(([c, a, m]) => <tr key={c} className="border-b border-rule align-top"><th scope="row" className="py-3 pr-4 text-left font-semibold">{c}</th><td className="py-3 pr-4">{a}</td><td className="py-3 text-mid">{m}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="verify" className="flex flex-col gap-4">
          <h2 id="verify" className="heading text-3xl">Check it yourself</h2>
          <ul className="flex max-w-[72ch] flex-col gap-2">
            {contract && <li><a className="link" href={`${contract}?tab=contract`} target="_blank" rel="noreferrer">Read the verified contract source on the QIE explorer</a>. {chain.name}, chain {chain.id}.</li>}
            <li>The repository&apos;s <code className="font-mono text-[0.8125rem]">scripts/verify-bytecode.js</code> compares the code on {chain.name} with the compiled source and checks the compiler metadata hash.</li>
            <li>Every programme page shows its policy hash, the fingerprint of its terms and roster that the contract stored when it was funded.</li>
            <li><a className="link" href={`${REPO_URL}/blob/main/docs/SECURITY.md`} target="_blank" rel="noreferrer">The full security notes</a>, <a className="link" href={`${REPO_URL}/blob/main/docs/AUDIT.md`} target="_blank" rel="noreferrer">the contract self-review</a> and <a className="link" href={`${REPO_URL}/blob/main/docs/KNOWN_LIMITS.md`} target="_blank" rel="noreferrer">the known limits</a> are in the repository.</li>
            <li>This app has no backend, database, account system, cookie or analytics, and never sees a key. <Link className="link" href="/integrate">Developers</Link> can read how it talks to the chain.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
