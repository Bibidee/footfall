import { Mark } from "@/components/brand/Mark";

const POINTS = [
  ["Wallets are cheap to create.", "A count rises when wallets are made, not when they are used."],
  ["A reported milestone is a claim.", "When the team being paid also reports the result, the funder has to take it on trust."],
  ["A rule fixed in advance can be read by everyone.", "A payment condition set before any money moves, and enforced by the contract, can be checked by anyone afterwards."],
] as const;

/** Why a wallet count falls short, with a small picture of the alternative. The picture is an idea, not data, and says so. */
export function Problem() {
  return (
    <section aria-labelledby="problem" className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
      <div className="flex flex-col gap-6">
        <h2 id="problem" className="heading text-4xl md:text-6xl">A wallet count is not evidence of use.</h2>
        <p className="max-w-[48ch] text-lg">
          Adoption funding is often paid against numbers that are easy to produce and hard to interpret. Footfall asks for something narrower that anyone can check: a merchant paid twice, a set time apart.
        </p>
        <ul className="flex flex-col gap-4">
          {POINTS.map(([t, d]) => (
            <li key={t} className="flex gap-3.5"><span aria-hidden className="led mt-[0.4375rem]" /><p className="max-w-[52ch]"><b className="font-semibold">{t}</b> <span className="text-mid">{d}</span></p></li>
          ))}
        </ul>
      </div>

      <figure className="flex flex-col gap-3" aria-label="Illustration: a count of wallets compared with two payments a set time apart">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="plate flex flex-col gap-5 rounded-xl p-6">
            <p className="silk">A count says</p>
            <p className="heading text-5xl">6 wallets</p>
            <div aria-hidden className="flex gap-1.5">{Array.from({ length: 6 }, (_, i) => <Mark key={i} kind="payment" className="h-7 w-5" />)}</div>
            <p className="text-sm text-mid">Six wallets exist. Nothing says what, if anything, they did.</p>
          </div>
          <div className="device flex flex-col gap-5 rounded-xl p-6">
            <p className="silk">A condition says</p>
            <p className="heading text-5xl">Paid twice</p>
            <div aria-hidden className="flex items-center gap-2"><Mark kind="payment" className="h-7 w-5" /><span className="interval h-0.5 w-14" /><Mark kind="activated" className="h-7 w-5" /></div>
            <p className="text-sm text-mid">One merchant, two customer payments, at least the agreed interval apart. The contract records it.</p>
          </div>
        </div>
        <figcaption className="text-xs text-mid">Illustration of the idea, not data.</figcaption>
      </figure>
    </section>
  );
}
