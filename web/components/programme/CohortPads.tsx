import { Mark } from "@/components/brand/Mark";

/** A cohort as a row of pads: a ringed jade LED for each activated wallet, an empty well for each that has not. More than 14 wallets is shown as a count only. */
export function CohortPads({ activated, roster }: { activated: number; roster: number }) {
  const label = `${activated} of ${roster} enrolled wallets activated`;
  return (
    <span className="inline-flex flex-col gap-1.5" role="img" aria-label={label}>
      <span className="tnum text-sm font-semibold">{activated} of {roster}</span>
      {roster <= 14 && (
        <span aria-hidden className="flex max-w-[9.5rem] flex-wrap gap-1">
          {Array.from({ length: roster }, (_, i) => <Mark key={i} kind={i < activated ? "activated" : "enrolled"} className="h-4 w-3" />)}
        </span>
      )}
    </span>
  );
}
