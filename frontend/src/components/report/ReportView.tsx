"use client";

import { Download, FileDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { buttonStyles } from "@/components/ui/Button";
import type { MatchTotals } from "@/lib/matching";
import { rupees } from "@/lib/matching";
import type { ReportNumbers, ReportQuery, ReportResult, ResultTab, SupplierMessages } from "@/lib/reports";
import { ResultsPanel } from "./ResultsPanel";
import { type ShareApi, SharePopover } from "./SharePopover";
import { SupplierMessagesDialog } from "./SupplierMessagesDialog";
import { TotalsCards } from "./TotalsCards";

// The Report page (Report.dc.html): header with Share / PDF / Excel, the four
// totals, notes, then the bills. Used by the real report and the sample one,
// which pass in where the data comes from.

type Props = {
  clientName: string;
  monthLabel: string;
  clientHref: string;
  reportsHref: string;
  filesHref: string;
  isSample?: boolean;
  stale?: boolean;
  finishedAt?: string | null;
  totals: MatchTotals;
  numbers: ReportNumbers;
  // the bills
  query: ReportQuery;
  onQuery: (change: Partial<ReportQuery>) => void;
  tabCounts: Record<ResultTab, number>;
  results: ReportResult[];
  total: number;
  pageSize: number;
  pages: number;
  loading?: boolean;
  // actions
  pdfHref: string;
  previewHref: string;
  share: ShareApi;
  onExcel: () => Promise<void>;
  loadMessages: () => Promise<SupplierMessages>;
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const ReportView = (props: Props) => {
  const { clientName, monthLabel, clientHref, reportsHref, filesHref, isSample, stale, finishedAt, totals, numbers } = props;
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);

  const excel = async () => {
    setExcelBusy(true);
    try {
      await props.onExcel();
    } finally {
      setExcelBusy(false);
    }
  };

  const notes = [
    totals.duplicates > 0 && `${plural(totals.duplicates, "duplicate bill")} counted once (see the Duplicates tab).`,
    totals.itcNotAvailable > 0 && `${rupees(totals.itcNotAvailable)} matched, but GSTR-2B says the ITC isn’t available. It isn’t counted as safe to claim.`,
    totals.notUsed.cdnr > 0 && `${plural(totals.notUsed.cdnr, "credit/debit note")} in GSTR-2B not matched yet (a later update).`,
    totals.notUsed.b2ba > 0 && `${plural(totals.notUsed.b2ba, "amended invoice")} (B2BA) in GSTR-2B not matched yet. Bills they affect are flagged.`,
    numbers.resolvedCount > 0 &&
      `${plural(numbers.resolvedCount, "bill")} missing here turned up in a later month’s GSTR-2B (${rupees(numbers.resolvedAmount)}), so ${numbers.resolvedCount === 1 ? "it isn’t" : "they aren’t"} counted as at risk now.`,
  ].filter((note): note is string => Boolean(note));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-subtle">
            <Link href={clientHref} className="text-brand hover:text-brand-hover">
              {clientName}
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={reportsHref} className="text-brand hover:text-brand-hover">
              Reports
            </Link>
          </nav>
          <h1 className="heading mt-1.5 text-2xl font-bold [overflow-wrap:anywhere] sm:text-[30px]">
            Reconciliation · {monthLabel}
            {isSample && (
              <span className="ml-2.5 inline-block rounded-full border border-warn-line bg-warn-bg px-2.5 py-0.5 align-middle font-sans text-xs font-semibold tracking-normal text-warn">
                Sample data
              </span>
            )}
          </h1>
          {finishedAt && (
            <p className="mt-1 text-[13px] text-subtle">
              Matched {new Date(finishedAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })} ·{" "}
              <Link href={filesHref} className="font-semibold text-brand hover:text-brand-hover">
                See the files
              </Link>
            </p>
          )}
        </div>
        <div className="relative flex flex-wrap gap-2.5 max-sm:w-full">
          <SharePopover share={props.share} previewHref={props.previewHref} />
          <a
            href={props.pdfHref}
            target="_blank"
            rel="noopener"
            title="Opens the report as the business owner sees it, ready to print or save as PDF"
            className="inline-flex items-center gap-2 rounded-[10px] border border-line-input bg-white px-3.5 py-2.5 text-sm font-semibold text-ink transition hover:bg-gray-50 active:scale-[0.98] max-sm:flex-1 max-sm:justify-center"
          >
            <FileDown size={16} aria-hidden="true" />
            Download PDF
          </a>
          <button
            type="button"
            onClick={() => void excel()}
            disabled={excelBusy}
            className={buttonStyles("primary", "md", "px-4 py-2.5 text-sm max-sm:flex-[1_1_100%]")}
          >
            {excelBusy ? <Spinner size={16} /> : <Download size={16} aria-hidden="true" />}
            Download Excel
          </button>
        </div>
      </div>

      {stale && (
        <div role="status" className="mt-5 flex animate-fade-up flex-wrap items-center gap-3.5 rounded-2xl border border-warn-line bg-warn-bg p-4">
          <span aria-hidden="true" className="inline-flex size-9 flex-none items-center justify-center rounded-xl bg-white text-[#B54708]">
            <RefreshCw size={18} />
          </span>
          <div className="min-w-0 flex-[1_1_240px]">
            <p className="font-semibold">The files changed after this match</p>
            <p className="mt-0.5 text-sm text-muted">These results are from before the change. Match again on the files page to update them.</p>
          </div>
          <Link href={filesHref} className={buttonStyles("primary", "md", "text-sm max-sm:w-full")}>
            Go to the files
          </Link>
        </div>
      )}

      <TotalsCards totals={totals} numbers={numbers} onMessages={() => setMessagesOpen(true)} />

      {notes.length > 0 && (
        <ul className="mt-3.5 flex flex-col gap-1 text-[13px] text-subtle">
          {notes.map((note) => (
            <li key={note}>• {note}</li>
          ))}
        </ul>
      )}

      <ResultsPanel
        query={props.query}
        onQuery={props.onQuery}
        tabCounts={props.tabCounts}
        results={props.results}
        total={props.total}
        pageSize={props.pageSize}
        pages={props.pages}
        loading={props.loading}
      />

      <SupplierMessagesDialog open={messagesOpen} onClose={() => setMessagesOpen(false)} load={props.loadMessages} />
    </>
  );
};
