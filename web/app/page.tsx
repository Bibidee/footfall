"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FOOTFALL_ADDRESS, chain } from "../lib/config";
import { addrUrl } from "../lib/config";
import { NotConfigured } from "../components/ui";

export default function Home() {
  const router = useRouter();
  const [id, setId] = useState("");
  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">Pay for activation, not for wallet counts.</h1>
        <p className="max-w-2xl text-lg text-mute">
          A funder fixes a cohort of merchant wallets and a payment policy before any activity. The builder is paid only when enough of
          those merchants complete real, repeat checkout payments that the contract itself records. No oracle, no admin, no server between
          the evidence and the payout.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/create" className="btn-primary">Create a programme</Link>
          <Link href="/integrate" className="btn-ghost">Integrate the checkout</Link>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="text-base font-semibold">Open a programme dashboard</h2>
        {!FOOTFALL_ADDRESS && <NotConfigured />}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (/^\d+$/.test(id)) router.push(`/program/${id}`); }}>
          <input className="input max-w-[12rem]" inputMode="numeric" placeholder="Programme ID" aria-label="Programme ID" value={id} onChange={(e) => setId(e.target.value)} />
          <button className="btn-primary" disabled={!/^\d+$/.test(id)}>Open</button>
        </form>
        {FOOTFALL_ADDRESS && (
          <p className="text-xs text-mute">Contract <a className="mono underline" href={addrUrl(FOOTFALL_ADDRESS)} target="_blank" rel="noreferrer">{FOOTFALL_ADDRESS}</a> on {chain.name}</p>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["Prospective", "The cohort and the qualifying action are fixed before any activity, so a wallet that is not enrolled cannot create a counted invoice."],
          ["Repeat use", "The unit of success is an enrolled merchant receiving two real payments separated by an agreed interval."],
          ["Honest boundary", "Footfall proves policy compliance. It does not prove personhood, a real sale or organic demand."],
        ].map(([t, d]) => (
          <div key={t} className="card"><h3 className="mb-1 text-sm font-semibold">{t}</h3><p className="text-sm text-mute">{d}</p></div>
        ))}
      </section>
    </div>
  );
}
