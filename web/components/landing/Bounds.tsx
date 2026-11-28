import { Mark } from "@/components/brand/Mark";

const PROVES = [
  "An enrolled wallet received two separate invoices, each paid in QUSDC through the contract, inside the window.",
  "Each was at or above the minimum, and the second came at least the repeat interval after the first.",
  "Each enrolled wallet counts once. A wallet that was not enrolled cannot create a counted invoice.",
  "The money moved only when the recorded count crossed the agreed threshold.",
];
const DOES_NOT = [
  "That a wallet is a unique person or business.",
  "That a sale was real, or that demand is organic.",
  "That payer and merchant are independent: collusion, reimbursement and off-chain deals are not detected.",
  "That wallet ownership has not changed hands. The funder accepts the cohort and its risks before depositing.",
];

/** What the contract proves is drawn lit and solid, what it does not is drawn as empty wells in a dashed panel: the product's honesty as a visual rule. */
export function Bounds() {
  return (
    <section aria-labelledby="bounds" className="flex flex-col gap-6">
      <h2 id="bounds" className="heading text-4xl md:text-5xl">What the contract proves, and what it does not</h2>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="reveal plate rounded-xl p-6 md:p-8">
          <h3 className="heading mb-5 text-3xl md:text-4xl">Proves</h3>
          <ul className="flex flex-col gap-4">
            {PROVES.map((t) => <li key={t} className="flex gap-3"><Mark kind="payment" className="mt-1" /><span>{t}</span></li>)}
          </ul>
        </div>
        <div className="reveal rounded-xl border-2 border-dashed border-edge bg-sunk/60 p-6 md:p-8">
          <h3 className="heading mb-5 text-3xl text-mid md:text-4xl">Does not prove</h3>
          <ul className="flex flex-col gap-4">
            {DOES_NOT.map((t) => <li key={t} className="flex gap-3"><Mark kind="enrolled" className="mt-1" /><span className="text-mid">{t}</span></li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}
