import Link from "next/link";
import { CodeBlock } from "@/components/ui/code-block";
import { Addr } from "@/components/ui/addr";
import { EXPLORER, FEATURED_PROGRAM_ID, FOOTFALL_ADDRESS, IS_MAINNET, REPO_URL, TOKEN_SYMBOL, chain } from "@/lib/config";
import { QUSDC_ADDRESS, REVERT_MESSAGES } from "../../../../helper";
import deployment from "../../../../deployments/qie-1990.json";

const APP_ORIGIN = "https://the-footfall.vercel.app";

const CHAIN_CONFIG = `import { defineChain } from "viem";

// QIE Mainnet. The same object is exported as \`qieMainnet\` by helper/chain.ts.
export const qieMainnet = defineChain({
  id: 1990,
  name: "QIE Mainnet",
  nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc1mainnet.qie.digital"] } },   // rpc2mainnet to rpc5mainnet answer the same chain
  blockExplorers: { default: { name: "QIE Explorer", url: "https://mainnet.qie.digital" } },
});`;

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
// { exists, paid, merchant, amount, payer, paidAt, expiresAt, startsAt, now, payable }`;

const PAYMENT_LINK = `// A payment request is an invoice plus a link. The hosted checkout takes both numbers from the address:
const link = \`${APP_ORIGIN}/pay/\${programId}/\${invoiceId}\`;

// Or build your own checkout page: read the invoice, show it, call payInvoice. Either way the customer pays through the contract.
// refHash is 32 opaque bytes that you choose. It is public. Never put personal data in it; a hash of your own order number is typical:
//   createInvoice(programId, amount, keccak256(toBytes(orderNumber)))`;

const READ_STATE = `import { Footfall } from "./helper";
const footfall = new Footfall(FOOTFALL_ADDRESS, publicClient);          // no wallet, no key: these are eth_calls

const program = await footfall.getProgram(programId);                    // terms, roster size, activated count, invoice count, tier states, policyHash
const roster  = await footfall.getRoster(programId);                     // the cohort, in the order it was supplied
const escrow  = await footfall.escrow(programId);                        // [deposited, earned, locked, claimed, refunded, remaining], exact base units
const tier1   = await footfall.tierState(programId, 1);                  // 0 unmet, 1 earned, 2 claimed, 3 refunded

// Is this wallet enrolled, and how far has it got?
const progress = await footfall.getActivationProgress(programId, merchant);
// { enrolled, firstPaidAt, repeatEligibleAt, activated, firstInvoiceId, activationInvoiceId }`;

const READ_EVIDENCE = `// Why was a reward released? The two payments that activated a wallet are in contract state, with payer, amount and time:
const m  = await footfall.getMerchant(programId, merchant);              // { activated, firstPaidAt, activatedAt, firstInvoiceId, activationInvoiceId, paidCount }
const a  = await footfall.getInvoice(programId, m.firstInvoiceId);       // { merchant, amount, payer, paidAt, paid }
const b  = await footfall.getInvoice(programId, m.activationInvoiceId);
const elapsed = b.paidAt - a.paidAt;                                     // at least program.terms.minGap, or the wallet would not have activated

// The transaction behind a payment is in the InvoicePaid log. Give it a block at or before the programme was created:
const log = await footfall.findInvoicePaid(programId, m.firstInvoiceId, fromBlock);
log?.transactionHash;

// The whole record in one call, runnable as it stands (read-only, any node):
//   npx ts-node examples/read-evidence.ts --programme 3 --from-block 12209000`;

const SAMPLE_OUTPUT = `{
  "programmeId": "3",
  "contract": "0x5f76accd3f22a8d94e5b34f00858646717c6a471",
  "readAtBlock": "12243565",
  "window": { "startIso": "2026-11-27T11:35:00.000Z", "endIso": "2026-11-27T11:44:00.000Z", "endedAtReadTime": true },
  "rule": { "minAmount": "10000", "minGapSeconds": 120 },
  "tiers": [ { "tier": 1, "wallets": 2, "amount": "20000", "state": "claimed" },
             { "tier": 2, "wallets": 3, "amount": "30000", "state": "refunded" } ],
  "escrow": { "deposited": "50000", "earnedAndUnclaimed": "0", "lockedForUnearnedTiers": "0", "claimed": "20000", "refunded": "30000", "remaining": "0" },
  "merchants": [
    { "wallet": "0xe800dBE0C17164ec88592a1B36B3BDba022882C1", "status": "activated", "paymentsCounted": 2,
      "first":      { "invoiceId": "1", "amount": "10000", "payer": "0x3a9b7e21202b9BD4aFb8eaECCf7038B1C3aF69e1", "paidAtIso": "2026-11-27T11:37:10.000Z",
                      "tx": "0x3a1b77002195deeb6f5a78a987bd01953d15f2ccadde1c9ebd9473e2f413d975" },
      "activating": { "invoiceId": "4", "amount": "10000", "payer": "0x3a9b7e21202b9BD4aFb8eaECCf7038B1C3aF69e1", "paidAtIso": "2026-11-27T11:40:07.000Z",
                      "tx": "0x37a6d71fa4ae0c2f68a7c21fc11e6675079d8feb7b828604f46eed14b0c212aa" },
      "requiredIntervalSeconds": 120, "actualIntervalSeconds": 177 },
    …
  ]
}`;

const ERRORS = `import { Footfall, TransactionReverted, explainError } from "./helper";

try {
  await footfall.payInvoice(programId, invoiceId, { onHash: (h) => remember(h) });   // onHash fires as soon as the transaction is broadcast
} catch (e) {
  if (e instanceof TransactionReverted) {
    // Mined and failed: the hash is known, gas was spent, no token moved. It is a definite outcome.
    show(\`Failed on chain: \${EXPLORER}/tx/\${e.hash}\`);
  } else if (e?.cause?.code === 4001 || /rejected|denied/i.test(String(e?.message))) {
    show("You declined in your wallet. Nothing was sent.");
  } else if (hashWasRemembered()) {
    // Broadcast, but you do not know what became of it (a timeout while waiting for the receipt). Do NOT send again:
    // ask the chain about the remembered hash (getTransactionReceipt) and only resend if it says there is nothing.
    show("Sent, not yet confirmed. Checking…");
  } else {
    show(explainError(e));   // the contract's own reason in words, from the table below
  }
}`;

const MODEL = [
  ["Funder", "Fixes the terms and the cohort and moves the whole grant into the contract: createProgram."],
  ["Merchant", "An enrolled wallet creates invoices addressed to itself: createInvoice. Your dApp shows the invoice and a payment link."],
  ["Customer", "Pays through the contract: payInvoice. The merchant receives the exact amount, directly. The contract refuses a payer who is a merchant, the funder, the builder or any enrolled wallet."],
  ["Contract", "Records each payment. A wallet activates when a second invoice, at least the minimum, is paid at least the interval after its first. A tier is earned when enough wallets have activated."],
  ["Builder", "Is paid only by claim, which anyone may trigger and which can only go to the builder fixed at creation. After the end, an unearned tier is refunded to the funder by refund, which anyone may trigger."],
  ["Your app", "Reads state and events from any QIE RPC. There is no Footfall server, no API key and no webhook between your app and the contract."],
];

const INTERFACE: [string, string, string][] = [
  ["createProgram(policy, roster, tiers)", "Funder", "Fixes the terms and moves the full grant into the contract. Terms never change after this."],
  ["createInvoice(programId, amount, refHash)", "Enrolled merchant", "Creates an unpaid invoice addressed to the caller. refHash must not contain personal data."],
  ["payInvoice(programId, invoiceId)", "Customer", "Pays through the contract. Merchants, the funder, the builder and any enrolled wallet are refused. Needs a prior approval."],
  ["claim(programId, tier)", "Anyone", "Sends an earned tier to the fixed builder address. Tiers are numbered 1 and 2."],
  ["refund(programId, tier)", "Anyone", "After the programme ends, returns an unearned tier to the funder."],
];

const READS: [string, string][] = [
  ["getProgram(programId)", "Terms (funder, builder, window, interval, minimum, both tiers), roster size, activated count, invoice count, tier states, policy hash."],
  ["getRoster(programId)", "The cohort, in the order it was supplied. The policy hash covers this order."],
  ["getMerchant(programId, wallet)", "Enrolled, activated, first-payment and activation times, the two invoice ids, number of paid invoices."],
  ["getInvoice(programId, invoiceId)", "Merchant, amount, creation time, paid, payer, paid time, reference hash."],
  ["escrow(programId)", "Deposited, earned and unclaimed, locked, claimed, refunded, remaining: six exact amounts."],
  ["tierState(programId, tier) · isActive(programId) · isEnrolled(programId, wallet)", "Single-purpose reads for status displays."],
  ["programCount() · totalOpenLiabilities() · TOKEN()", "How many programmes exist; what every programme still owes in total; the settlement token."],
];

const TRIPS = [
  ["Set the gas limit yourself.", "QIE's public RPC under-estimates gas. A QUSDC transfer and createProgram both ran out of gas on mainnet with the estimated limit. The helper sets a floor per call (300,000 for invoices and claims, 600,000 for payments, 400,000 plus 100,000 per roster wallet for createProgram). Unused gas is refunded."],
  ["Read logs in ranges of at most 10,000 blocks, and never past the head.", "The public RPC answers 10,000 blocks and rejects 50,000, and a log query whose end is beyond the latest block returns an empty list instead of an error. An empty answer is not proof of no activity: clamp to the head, and treat a failed query as unknown. The helper does both; store the deployment block."],
  ["An invoice expires when the programme ends.", "The checkout shows that date as the expiry. A payment outside the window reverts."],
  ["A direct QUSDC transfer never counts.", "Only payments made through payInvoice are evidence. Tokens sent to the contract itself are not liabilities and cannot be withdrawn."],
  ["Customers earn nothing.", "The reward goes to the builder. The payer check exists so the cohort cannot pay itself into an activation; it does not stop a builder using fresh wallets, which the integrity page makes visible."],
  ["Contract wallets work.", "The contract has no tx.origin, code-size or signature checks. A multisig can fund, a merchant can be a contract wallet. Safe's own contracts are not deployed on QIE Mainnet at their standard addresses, so nothing here claims Safe compatibility."],
];

const row = "flex justify-between gap-4 border-b border-rule py-2.5 text-sm";

export default function Integrate() {
  const errors = Object.entries(REVERT_MESSAGES);
  const verified = FOOTFALL_ADDRESS ? `${EXPLORER}/address/${FOOTFALL_ADDRESS}?tab=contract` : undefined;
  return (
    <div className="flex flex-col gap-16">
      <header className="flex flex-col gap-4">
        <h1 className="display text-[clamp(3rem,9vw,6.5rem)]">Add the checkout to your dApp.</h1>
        <p className="max-w-[60ch] text-lg">
          Footfall is one contract and a small TypeScript helper. Your dApp creates and pays invoices through the contract and reads the result back. There is no server to call.
        </p>
      </header>

      <section aria-labelledby="model" className="flex flex-col gap-4" data-integration-model>
        <h2 id="model" className="heading text-3xl md:text-4xl">How the pieces fit</h2>
        <ul className="border-t border-rule">
          {MODEL.map(([who, what]) => (
            <li key={who} className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[9rem_1fr]">
              <h3 className="flex items-start gap-2.5 font-semibold"><span aria-hidden className="led mt-[0.4375rem]" />{who}</h3>
              <p className="max-w-[70ch] text-sm text-mid">{what}</p>
            </li>
          ))}
        </ul>
        <p className="max-w-[70ch] text-sm text-mid">The integration is the contract. Footfall&apos;s own application is one client of it, and nothing it does is unavailable to yours.</p>
      </section>

      <section aria-labelledby="where" className="flex flex-col gap-4">
        <h2 id="where" className="heading text-3xl md:text-4xl">The contract and the chain</h2>
        <dl className="grid gap-x-10 border-t border-rule md:grid-cols-2">
          <div className={row}><dt className="text-mid">Network</dt><dd>{chain.name} (chain id {chain.id})</dd></div>
          <div className={row}><dt className="text-mid">Settlement token</dt><dd>{TOKEN_SYMBOL}, 6 decimals</dd></div>
          {FOOTFALL_ADDRESS && (
            <div className={`${row} md:col-span-2`}><dt className="text-mid">Footfall address</dt><dd className="min-w-0 text-right"><Addr a={FOOTFALL_ADDRESS} full /></dd></div>
          )}
          {IS_MAINNET && (
            <div className={`${row} md:col-span-2`}><dt className="text-mid">QUSDC address</dt><dd className="min-w-0 text-right"><Addr a={QUSDC_ADDRESS} full /></dd></div>
          )}
        </dl>
        <CodeBlock label="chain configuration" code={CHAIN_CONFIG} />
        <p className="text-sm text-mid">The ABI is in <span className="font-mono">helper/abi.ts</span>, generated from the compiled contract.</p>
      </section>

      <section aria-labelledby="install" className="flex flex-col gap-4" data-no-package>
        <h2 id="install" className="heading text-3xl md:text-4xl">Getting the helper</h2>
        <p className="max-w-[70ch]"><b>There is no npm package.</b> Footfall has not published one, so there is no <span className="font-mono">npm install</span> line to copy and nothing to look for on a registry. A package is a proposal, not a product.</p>
        <ul className="border-t border-rule text-sm">
          <li className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[14rem_1fr]"><b>The helper</b><span className="text-mid">The <span className="font-mono">helper/</span> folder of the <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">repository</a> (MIT licence). Copy it into your project. It depends on <span className="font-mono">viem</span> only.</span></li>
          <li className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[14rem_1fr]"><b>The ABI</b><span className="text-mid"><span className="font-mono">helper/abi.ts</span>. Use it directly with any library if you would rather not use the helper.</span></li>
          <li className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[14rem_1fr]"><b>A runnable example</b><span className="text-mid"><span className="font-mono">examples/read-evidence.ts</span>: reads a programme and every wallet&apos;s activation record with no wallet and no key.</span></li>
          <li className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[14rem_1fr]"><b>A published package</b><span className="text-mid">Does not exist. Not claimed.</span></li>
        </ul>
      </section>

      <section aria-labelledby="start" className="flex flex-col gap-4">
        <h2 id="start" className="heading text-3xl md:text-4xl">Quick start: a merchant and a customer</h2>
        <CodeBlock label="quick start code" code={QUICKSTART} />
        <p className="text-sm text-mid">
          The sample checkout in this app is the reference implementation. A real, already paid invoice is at{" "}
          <Link className="link" href={`/pay/${FEATURED_PROGRAM_ID}/1`}>/pay/{FEATURED_PROGRAM_ID}/1</Link>.
        </p>
      </section>

      <section aria-labelledby="link" className="flex flex-col gap-4" data-payment-link>
        <h2 id="link" className="heading text-3xl md:text-4xl">Payment links</h2>
        <CodeBlock label="payment link code" code={PAYMENT_LINK} />
      </section>

      <section aria-labelledby="state" className="flex flex-col gap-4">
        <h2 id="state" className="heading text-3xl md:text-4xl">Reading a programme</h2>
        <CodeBlock label="programme state code" code={READ_STATE} />
        <ul className="border-t border-rule">
          {READS.map(([fn, what]) => (
            <li key={fn} className="grid gap-x-6 gap-y-1 border-b border-rule py-3 md:grid-cols-[22rem_1fr]">
              <code className="font-mono text-[0.8125rem] break-words">{fn}</code>
              <span className="text-sm text-mid">{what}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="evidence" className="flex flex-col gap-4" data-example-file>
        <h2 id="evidence" className="heading text-3xl md:text-4xl">Reading the evidence</h2>
        <CodeBlock label="activation evidence code" code={READ_EVIDENCE} />
        <p className="max-w-[70ch] text-sm text-mid">
          The output of that command against QIE Mainnet, read on 28 Nov 2026 (shortened to one wallet). Programme 3 is a labelled rehearsal run with wallets its builder controls; it is here because its payments are real and its numbers can be checked, not as adoption.
        </p>
        <CodeBlock label="example output" code={SAMPLE_OUTPUT} />
        <p className="max-w-[70ch] text-sm text-mid">
          Every amount is a decimal string of base units (<span className="font-mono">10000</span> is 0.01 for a 6-decimal token), so nothing is rounded. The same record, with the policy hash recomputed and a checker for exported files, is on each programme&apos;s <Link className="link" href="/app/reports">evidence report</Link>.
        </p>
      </section>

      <section aria-labelledby="errors" className="flex flex-col gap-4">
        <h2 id="errors" className="heading text-3xl md:text-4xl">Errors and uncertain transactions</h2>
        <CodeBlock label="error handling code" code={ERRORS} />
        <p className="max-w-[70ch] text-sm text-mid"><span className="font-mono">show</span>, <span className="font-mono">remember</span> and <span className="font-mono">hashWasRemembered</span> stand for your own interface and storage; they are not part of the helper.</p>
        <details className="plate rounded-xl p-5 text-sm">
          <summary className="cursor-pointer font-semibold">The contract&apos;s errors, in the words the helper returns ({errors.length})</summary>
          <ul className="mt-3 divide-y divide-rule">
            {errors.map(([name, msg]) => (
              <li key={name} className="grid gap-x-6 gap-y-1 py-2 md:grid-cols-[16rem_1fr]"><code className="font-mono text-xs break-words">{name}</code><span className="text-mid">{msg}</span></li>
            ))}
          </ul>
        </details>
      </section>

      <section aria-labelledby="iface" className="flex flex-col gap-4">
        <h2 id="iface" className="heading text-3xl md:text-4xl">Functions that change state</h2>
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

      <section aria-labelledby="refs" className="flex flex-col gap-4">
        <h2 id="refs" className="heading text-3xl md:text-4xl">References you can check</h2>
        <ul className="border-t border-rule text-sm" data-explorer-refs>
          {verified && <li className="flex flex-wrap justify-between gap-2 border-b border-rule py-3"><span>Footfall contract, verified source</span><a className="link" href={verified} target="_blank" rel="noreferrer">{`${EXPLORER.replace(/^https?:\/\//, "")}/address/…?tab=contract`}</a></li>}
          {IS_MAINNET && <li className="flex flex-wrap justify-between gap-2 border-b border-rule py-3"><span>QUSDC token</span><a className="link" href={`${EXPLORER}/address/${QUSDC_ADDRESS}`} target="_blank" rel="noreferrer">mainnet.qie.digital/address/{QUSDC_ADDRESS.slice(0, 8)}…</a></li>}
          {IS_MAINNET && <li className="flex flex-wrap justify-between gap-2 border-b border-rule py-3"><span>Deployment transaction (block {deployment.deployBlock.toLocaleString("en-US")})</span><a className="link" href={`${EXPLORER}/tx/${deployment.deployTx}`} target="_blank" rel="noreferrer">mainnet.qie.digital/tx/{deployment.deployTx.slice(0, 10)}…</a></li>}
        </ul>
        <p className="max-w-[70ch] text-sm text-mid">
          Documents in the repository: <a className="link" href={`${REPO_URL}/blob/main/docs/POLICY_ENCODING.md`} target="_blank" rel="noreferrer">the policy-hash encoding</a>,{" "}
          <a className="link" href={`${REPO_URL}/blob/main/docs/AUDIT.md`} target="_blank" rel="noreferrer">the self-review (not an independent audit)</a>,{" "}
          <a className="link" href={`${REPO_URL}/blob/main/docs/KNOWN_LIMITS.md`} target="_blank" rel="noreferrer">what Footfall does not prove</a> and{" "}
          <a className="link" href={`${REPO_URL}/blob/main/docs/ONBOARDING.md`} target="_blank" rel="noreferrer">onboarding for funders, merchants and developers</a>.
        </p>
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
