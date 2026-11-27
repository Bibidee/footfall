"use client";
import { FOOTFALL_ADDRESS, TOKEN_SYMBOL, chain } from "../../lib/config";
import { Addr, NotConfigured } from "../../components/ui";

const snippet = `import { Footfall, explainError } from "./helper";   // helper/ in the Footfall repo
import { createPublicClient, createWalletClient, custom, http } from "viem";

const publicClient = createPublicClient({ chain, transport: http() });
const walletClient = createWalletClient({ chain, transport: custom(window.qie ?? window.ethereum) });
const [account] = await walletClient.requestAddresses();
const footfall = new Footfall(FOOTFALL_ADDRESS, publicClient, { ...walletClient, account });

// Merchant creates an invoice (simulated first; throws the contract's reason if it would revert)
const { invoiceId } = await footfall.createInvoice(programId, 1_000_000n);   // 1.000000 ${TOKEN_SYMBOL}

// Customer pays (approves ${TOKEN_SYMBOL} if needed)
try { await footfall.payInvoice(programId, invoiceId); }
catch (e) { console.warn(explainError(e)); }

// Status for your own checkout page
const status = await footfall.getInvoiceStatus(programId, invoiceId);`;

export default function Integrate() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Integrate</h1>
      <p className="max-w-2xl text-mute">Footfall is a contract plus a small TypeScript helper. Your dApp creates and pays invoices through the contract; there is no server to call. The sample checkout in this app (<span className="mono">/pay/[programId]/[invoiceId]</span>) is the reference implementation.</p>
      {!FOOTFALL_ADDRESS ? <NotConfigured /> : (
        <div className="card text-sm"><p>Contract: <Addr a={FOOTFALL_ADDRESS} full /></p><p className="mt-1 text-mute">Network: {chain.name} (chain id {chain.id})</p></div>)}
      <div className="card space-y-2"><h2 className="text-sm font-semibold">Helper usage</h2><pre className="mono overflow-x-auto whitespace-pre rounded-lg bg-paper p-4 text-xs leading-relaxed">{snippet}</pre></div>
      <div className="card space-y-2 text-sm text-mute"><h2 className="text-sm font-semibold text-ink">Contract interface</h2>
        <ul className="list-disc space-y-1 pl-5"><li><span className="mono text-ink">createInvoice(programId, amount, refHash)</span>: enrolled merchants only; no personal data in <span className="mono">refHash</span>.</li>
          <li><span className="mono text-ink">payInvoice(programId, invoiceId)</span>: requires prior {TOKEN_SYMBOL} approval; merchants, funder and builder cannot pay.</li>
          <li><span className="mono text-ink">claim / refund(programId, tier)</span>: permissionless; tiers are 1 and 2.</li></ul>
        <p>The full ABI is in <span className="mono">helper/abi.ts</span>. A direct token transfer outside the checkout never counts.</p></div>
    </div>
  );
}
