import { Note } from "@/components/ui/states";

/** Says how much of the contract a listing covers, so an incomplete scan is never read as the whole portfolio. */
export function Coverage({ total, shown, floor, failed, complete, what = "programmes" }: { total: number; shown: number; floor: number; failed: number; complete: boolean; what?: string }) {
  if (total === 0) return null;
  if (complete) {
    return <p className="text-sm text-mid" data-coverage="complete">Complete: all {total} {what} on the contract were read (ids 1 to {total}).</p>;
  }
  return (
    <Note tone="warn" className="max-w-[78ch]" >
      <span data-coverage="partial">
        <b>Partial view.</b> {shown} of {total} {what} read so far{floor > 1 ? <>; the scan never goes below id {floor}, so older {what} are not included</> : null}
        {failed > 0 ? <>; {failed} could not be read</> : null}. Treat anything counted here as a count of what was read, not of everything on the contract.
      </span>
    </Note>
  );
}
