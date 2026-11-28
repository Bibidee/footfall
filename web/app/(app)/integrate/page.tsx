import Link from "next/link";
import { CodeBlock } from "@/components/ui/code-block";
import { Addr } from "@/components/ui/addr";
import { EXPLORER, FEATURED_PROGRAM_ID, FOOTFALL_ADDRESS, TOKEN_SYMBOL, chain } from "@/lib/config";

const QUICKSTART = `import { Footfall, explainError } from "./helper";           // helper/ from the Footfall repository
import { createPublicClient, createWalletClient, custom, http } from "viem";
import { qieMainnet } from "./helper/chain";

const publicClient = createPublicClient({ chain: qieMainnet, transport: http() });
const provider = window.qie ?? window.ethereum;                // QIE Wallet first, any EIP-1193 wallet as fallback
const [account] = await provider.request({ method: "eth_requestAccounts" });
const walletClient = createWalletClient({ account, chain: qieMainnet, transport: custom(provider) });

const footfall = new Footfall(FOOTFALL_ADDRESS, publicClient, walletClient);

// Merchant, from an enrolled wallet. Simulated first; throws the contract's reason if it would revert.
const { invoiceId } = await footfall.createInvoice(programId, 1_000_000n);   // 1.000000 ${TOKEN_SYMBOL}

// Customer. Approves ${TOKEN_SYMBOL} when needed, then pays.
try {
  const { hash } = await footfall.payInvoice(programId, invoiceId);
} catch (e) {
  showToUser(explainError(e));   // "This wallet is not enrolled in the programme." and so on
}

// For your own status page
const status = await footfall.getInvoiceStatus(programId, invoiceId);
// { exists, paid, merchant, amount, payer, paidAt, expiresAt, payable }`;

const INTERFACE: [string, string, string][] = [
  ["createProgram(policy, roster, tiers)", "Funder", "Fixes the terms and moves the full grant into the contract. Terms never change after this."],
  ["createInvoice(programId, amount, refHash)", "Enrolled merchant", "Creates an unpaid invoice addressed to the caller. refHash must not contain personal data."],
  ["payInvoice(programId, invoiceId)", "Customer", "Pays through the contract. Merchants, the funder, the builder and any enrolled wallet are refused. Needs a prior approval."],
  ["claim(programId, tier)", "Anyone", "Sends an earned tier to the fixed builder address. Tiers are numbered 1 and 2."],
  ["refund(programId, tier)", "Anyone", "After the programme ends, returns an unearned tier to the funder."],
];

const TRIPS = [
  ["Set the gas limit yourself.", "QIE's public RPC under-estimates gas. A QUSDC transfer and createProgram both ran out of gas on mainnet with the estimated limit. The helper sets a floor per call (300,000 for invoices and claims, 600,000 for payments, 400,000 plus 100,000 per roster wallet for createProgram). Unused gas is refunded."],
  ["Read logs in ranges of at most 10,000 blocks.", "The public RPC answered 10,000 blocks and rejected 50,000. The helper pages for you; store the deployment block."],
  ["An invoice expires when the programme ends.", "The checkout shows that date as the expiry. A payment outside the window reverts."],
  ["A direct QUSDC transfer never counts.", "Only payments made through payInvoice are evidence."],
  ["Customers earn nothing.", "The reward goes to the builder. The payer check exists so the cohort cannot pay itself into an activation."],
];

export default function Integrate() {
  return (
    <div className="flex flex-col gap-16">
      <header className="flex flex-col gap-4">
        <h1 className="display text-[clamp(3rem,9vw,6.5rem)]">Add the checkout to your dApp.</h1>
        <p className="max-w-[60ch] text-lg">
          Footfall is one contract and a small TypeScript helper. Your dApp creates and pays invoices through the contract. There is no server to call.
        </p>
      </header>

      <section aria-labelledby="where" className="flex flex-col gap-4">
        <h2 id="where" className="heading text-3xl md:text-4xl">The contract</h2>
        <dl className="grid gap-x-10 border-t border-rule md:grid-cols-2">
          <div className="flex justify-between gap-4 border-b border-rule py-2.5 text-sm"><dt className="text-mid">Network</dt><dd>{chain.name} (chain id {chain.id})</dd></div>
          <div className="flex justify-between gap-4 border-b border-rule py-2.5 text-sm"><dt className="text-mid">Settlement token</dt><dd>{TOKEN_SYMBOL}, 6 decimals</dd></div>
          {FOOTFALL_ADDRESS && (
            <div className="flex justify-between gap-4 border-b border-rule py-2.5 text-sm md:col-span-2"><dt className="text-mid">Address</dt><dd className="min-w-0 text-right"><Addr a={FOOTFALL_ADDRESS} full /></dd></div>
          )}
          {FOOTFALL_ADDRESS && (
            <div className="flex justify-between gap-4 border-b border-rule py-2.5 text-sm md:col-span-2">
              <dt className="text-mid">Verified source</dt>
              <dd><a className="link" href={`${EXPLORER}/address/${FOOTFALL_ADDRESS}?tab=contract`} target="_blank" rel="noreferrer">Read it on the explorer</a></dd>
            </div>
          )}
        </dl>
        <p className="text-sm text-mid">The ABI is in <span className="font-mono">helper/abi.ts</span>, generated from the compiled contract. No package registry is involved: copy <span className="font-mono">helper/</span> into your project.</p>
      </section>

      <section aria-labelledby="start" className="flex flex-col gap-4">
        <h2 id="start" className="heading text-3xl md:text-4xl">Quick start</h2>
        <CodeBlock label="quick start code" code={QUICKSTART} />
        <p className="text-sm text-mid">
          The sample checkout in this app is the reference implementation. A real, already paid invoice is at{" "}
          <Link className="link" href={`/pay/${FEATURED_PROGRAM_ID}/1`}>/pay/{FEATURED_PROGRAM_ID}/1</Link>.
        </p>
      </section>

      <section aria-labelledby="iface" className="flex flex-col gap-4">
        <h2 id="iface" className="heading text-3xl md:text-4xl">Interface</h2>
        <ul className="border-t border-rule">
          {INTERFACE.map(([fn, who, what]) => (
            <li key={fn} className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[22rem_9rem_1fr]">
              <code className="font-mono text-[0.8125rem] break-words">{fn}</code>
              <span className="text-sm font-medium">{who}</span>
              <span className="text-sm text-mid">{what}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="trips" className="flex flex-col gap-4">
        <h2 id="trips" className="heading text-3xl md:text-4xl">What will trip you up</h2>
        <ul className="border-t border-rule">
          {TRIPS.map(([t, d]) => (
            <li key={t} className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[20rem_1fr]">
              <h3 className="flex items-start gap-2.5 font-semibold"><span aria-hidden className="led mt-[0.4375rem]" />{t}</h3>
              <p className="max-w-[62ch] text-sm text-mid">{d}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
