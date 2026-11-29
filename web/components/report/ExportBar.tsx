"use client";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { activationCsv, paymentsCsv, reportJson, type Report } from "@/lib/report";

/** Hands a string to the browser as a file. Nothing is uploaded anywhere: the file is made here, from what this page has read. */
function save(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * The exports of one programme's evidence. JSON carries every figure as an exact decimal string; the two CSV files carry the activation
 * records and the qualifying payments, with every cell that a spreadsheet could read as a formula made inert. Print opens the browser's
 * own print dialog, from which the page can be saved as a PDF: there is no server-side PDF and none is claimed.
 */
export function ExportBar({ report }: { report: Report }) {
  const id = report.programme.id;
  return (
    <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="Export this report" data-export-bar>
      <Button variant="outline" size="sm" data-testid="export-json" onClick={() => save(`footfall-programme-${id}-evidence.json`, reportJson(report), "application/json")}>
        <Download aria-hidden /> JSON
      </Button>
      <Button variant="outline" size="sm" data-testid="export-activations-csv" onClick={() => save(`footfall-programme-${id}-activations.csv`, activationCsv(report), "text/csv;charset=utf-8")}>
        <Download aria-hidden /> Activations (CSV)
      </Button>
      <Button variant="outline" size="sm" data-testid="export-payments-csv" onClick={() => save(`footfall-programme-${id}-payments.csv`, paymentsCsv(report), "text/csv;charset=utf-8")}>
        <Download aria-hidden /> Payments (CSV)
      </Button>
      <Button variant="outline" size="sm" data-testid="print-report" onClick={() => window.print()}>
        <Printer aria-hidden /> Print or save as PDF
      </Button>
    </div>
  );
}
