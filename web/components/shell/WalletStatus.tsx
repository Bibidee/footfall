"use client";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { chain } from "@/lib/config";
import { short } from "@/lib/format";
import { useQieId } from "@/lib/qieid";
import { useWallet } from "@/lib/wallet";
import { cn } from "@/lib/utils";

/** The wallet in one pill: who is connected and whether the wallet is on the right network. Actions are the ones that make sense now. */
export function WalletPill({ className }: { className?: string }) {
  const w = useWallet();
  const qieId = useQieId(w.account);
  if (!w.account) {
    return <Button variant="quiet" size="sm" className={className} onClick={() => void w.connect()}><Wallet aria-hidden /> Connect wallet</Button>;
  }
  if (w.wrongChain) {
    return <Button variant="alarm" size="sm" className={className} onClick={w.switchChain}>Switch to {chain.name}</Button>;
  }
  return (
    <span className={cn("inline-flex h-10 items-center gap-2.5 rounded-full border-2 border-edge px-3.5 md:h-9", className)} title={qieId ? `${qieId} · ${w.account}` : w.account}>
      <span aria-hidden className="led" data-kind="go" />
      <span translate="no" className="font-mono text-xs">{qieId ?? short(w.account)}</span>
      <span className="sr-only">Connected with {w.walletKind} on {chain.name}</span>
    </span>
  );
}

/** The full connection card: wallet, account, network and status, with the one action that applies. For the application sidebar and the overview. */
export function WalletCard({ className }: { className?: string }) {
  const w = useWallet();
  const qieId = useQieId(w.account);
  const status = !w.account ? "Not connected" : w.wrongChain ? "Wrong network" : "Connected";
  const rows: [string, string][] = [
    ["Wallet", w.account ? (w.walletKind ?? "Wallet") : "None connected"],
    ["Account", w.account ? (qieId ? `${qieId} · ${short(w.account)}` : short(w.account)) : "Read-only"],
    ["Network", w.wrongChain && w.walletChainId ? `Wallet on chain ${w.walletChainId}; needs ${chain.id}` : `${chain.name} (chain ${chain.id})`],
  ];
  return (
    <section aria-label="Wallet connection" className={cn("plate flex flex-col gap-3 rounded-xl p-4", className)}>
      <p className="silk flex items-center gap-2">
        <span aria-hidden className="led" data-kind={status === "Connected" ? "go" : status === "Wrong network" ? undefined : "off"} />
        {status}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-mid">{k}</dt><dd translate="no" className="min-w-0 break-words text-right">{v}</dd></div>
        ))}
      </dl>
      {!w.account && (
        w.wallets.length >= 2
          ? <div className="flex flex-col gap-2">{w.wallets.map((d) => <Button key={d.id} size="sm" variant={d.kind === "qie" ? "default" : "outline"} onClick={() => void w.connect(d.kind)}>Connect {d.kind === "qie" ? "QIE Wallet" : "browser wallet"}</Button>)}</div>
          : <Button size="sm" onClick={() => void w.connect()}>Connect wallet</Button>
      )}
      {!w.account && w.wallets.length === 0 && <p className="text-xs text-mid" data-no-wallet>No wallet detected. QIE Wallet is the wallet this product is built for; <a className="link" href="https://docs.qie.digital/getting-started-with-qie-blockchain/2.-set-up-a-wallet" target="_blank" rel="noreferrer">QIE&apos;s guide to setting one up</a>. Everything can be read without one.</p>}
      {w.account && w.wrongChain && <Button size="sm" variant="alarm" onClick={w.switchChain}>Switch to {chain.name}</Button>}
      {w.account && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="quiet" onClick={() => void w.switchAccount()}>Switch account</Button>
          <Button size="sm" variant="quiet" onClick={() => void w.disconnect()}>Disconnect</Button>
        </div>
      )}
    </section>
  );
}
