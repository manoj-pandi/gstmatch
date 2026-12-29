"use client";

import { ChevronDown, Copy } from "lucide-react";
import { useState } from "react";
import { StatusPill } from "@/components/ui/StatusPill";
import { cn } from "@/lib/cn";
import { BUCKET_PILL, rupees, showDate } from "@/lib/matching";
import { copyText, type ReportResult } from "@/lib/reports";
import { toast } from "@/lib/toast";

// One bill in the report: a row that opens to show why, and (for mismatch and
// missing bills) the message to send the supplier.
//   tablet+: a grid like the design's table
//   phone:   a stacked card (status and GST on top, the rest underneath)

const PILL_LABELS = { matched: "✓ Matched", mismatch: "! Mismatch", missing_in_2b: "× Missing in 2B", only_in_2b: "? Only in 2B" } as const;

export const RESULT_GRID = "sm:grid-cols-[140px_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_120px_32px]";

const bookCell = (row: ReportResult) => {
  if (row.bucket === "only_in_2b") return { text: "Not in your books", className: "text-subtle" };
  // the date is shown so that sorting by Date has something to see
  const parts = [row.invoiceNo ?? "No invoice no.", showDate(row.invoiceDate) || null, row.bookTax === null ? null : rupees(row.bookTax)].filter(Boolean);
  return { text: parts.join(" · "), className: "" };
};

const portalCell = (row: ReportResult) => {
  if (row.bucket === "missing_in_2b") {
    return row.resolvedIn ? { text: `Found in ${row.resolvedIn}`, className: "text-ok" } : { text: "Not found", className: "text-bad" };
  }
  const tax = row.portalTax === null ? null : rupees(row.portalTax);
  // the 2B date only when it isn't the bill's date, to keep the row short
  const date = row.portalDate && row.portalDate !== row.invoiceDate ? showDate(row.portalDate) : null;
  if (row.rule === "same_pan") return { text: ["Other GSTIN", date, tax].filter(Boolean).join(" · "), className: "text-warn" };
  if (row.bucket === "only_in_2b") return { text: [row.invoiceNo, showDate(row.invoiceDate) || null, tax].filter(Boolean).join(" · "), className: "text-info" };
  return { text: [date, tax ?? "–"].filter(Boolean).join(" · "), className: row.bucket === "mismatch" ? "text-warn" : "" };
};

const gstOf = (row: ReportResult) => (row.bucket === "only_in_2b" ? row.portalTax : (row.bookTax ?? row.portalTax));

type Props = { row: ReportResult; index: number; open: boolean; onToggle: () => void };

export const ResultRow = ({ row, index, open, onToggle }: Props) => {
  const [copied, setCopied] = useState(false);
  const book = bookCell(row);
  const portal = portalCell(row);
  const gst = gstOf(row);
  const atRisk = row.amountAtRisk > 0 && !row.resolvedIn && row.counted;
  const message = row.counted && !row.resolvedIn ? row.supplierMessage : null;
  const detailId = `result-${row.id}`;

  const copy = async () => {
    if (!message) return;
    if (await copyText(message)) {
      setCopied(true);
      toast.success("Message copied. Paste it into an email or WhatsApp.");
      window.setTimeout(() => setCopied(false), 2400);
    } else {
      toast.error("Couldn’t copy. Select the text and copy it yourself.");
    }
  };

  return (
    <li className="animate-slide-in border-t border-[#F2F4F7]" style={{ animationDelay: `${Math.min(index, 12) * 0.03}s` }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={detailId}
        className={cn(
          "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3.5 text-left text-sm transition-colors hover:bg-[#F9FAFB] sm:gap-3 sm:px-5",
          RESULT_GRID,
          !row.counted && "bg-canvas/50",
        )}
      >
        <span className="col-start-1 row-start-1 justify-self-start sm:col-auto sm:row-auto">
          {row.counted ? (
            <StatusPill status={BUCKET_PILL[row.bucket]} label={PILL_LABELS[row.bucket]} />
          ) : (
            <span className="inline-flex items-center rounded-full bg-[#F2F4F7] px-2.5 py-1 text-xs font-semibold text-muted">Duplicate</span>
          )}
        </span>
        <span className="col-span-2 min-w-0 sm:col-span-1">
          <strong className="block [overflow-wrap:anywhere]">{row.supplierName ?? "Unknown supplier"}</strong>
          <span className="tabular font-mono text-xs text-subtle">{row.supplierGstin ?? "No GSTIN"}</span>
        </span>
        <span className={cn("tabular col-span-2 min-w-0 text-[13px] text-subtle [overflow-wrap:anywhere] sm:col-span-1 sm:text-sm sm:text-ink", book.className)}>
          <span className="sm:hidden">Your bill: </span>
          {book.text}
        </span>
        <span className={cn("tabular col-span-2 min-w-0 text-[13px] [overflow-wrap:anywhere] sm:col-span-1 sm:text-sm", portal.className || "text-subtle sm:text-ink")}>
          <span className="text-subtle sm:hidden">In GSTR-2B: </span>
          {portal.text}
        </span>
        <span className="col-start-2 row-start-1 text-right sm:col-auto sm:row-auto">
          <span className="tabular block font-semibold">{gst === null ? "–" : rupees(gst)}</span>
          {atRisk && <span className="tabular block text-xs font-semibold text-bad">{rupees(row.amountAtRisk)} at risk</span>}
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={cn("hidden text-subtle transition-transform duration-200 sm:block", open && "rotate-180")}
        />
      </button>

      {open && (
        <div id={detailId} className="mx-3 mb-3.5 flex animate-drop flex-wrap items-start gap-4 rounded-xl bg-canvas p-4 sm:mx-5 sm:mb-4">
          <div className="min-w-0 flex-[1_1_360px]">
            <p className="text-[13px] font-semibold text-subtle">Why</p>
            <p className="mt-1 text-[15px] leading-relaxed">{row.reasonText}</p>
            {row.resolvedIn && (
              <p className="mt-2 rounded-lg border border-ok-line bg-ok-bg px-3 py-2 text-[13px] text-ok">
                Found in the {row.resolvedIn} GSTR-2B: the supplier filed it late, so this credit isn’t at risk any more.
              </p>
            )}
            {row.flags.length > 0 && (
              <ul className="mt-2 flex flex-col gap-0.5 text-[13px] text-muted">
                {row.flags.map((flag) => (
                  <li key={flag.code}>• {flag.text}</li>
                ))}
              </ul>
            )}
          </div>
          {message && (
            <div className="flex flex-[1_1_100%] flex-wrap items-start gap-3 rounded-[10px] border border-line bg-white p-3.5">
              <div className="min-w-0 flex-[1_1_360px]">
                <p className="mb-1 text-xs font-semibold tracking-wide text-subtle">MESSAGE FOR THE SUPPLIER</p>
                <p className="text-sm leading-relaxed whitespace-pre-line text-body">{message}</p>
              </div>
              <button
                type="button"
                onClick={() => void copy()}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-3.5 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98] max-sm:w-full max-sm:justify-center",
                  copied ? "animate-pop bg-ok" : "bg-brand hover:bg-brand-hover",
                )}
              >
                {!copied && <Copy size={15} aria-hidden="true" />}
                {copied ? "Copied ✓" : "Copy message"}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
};
