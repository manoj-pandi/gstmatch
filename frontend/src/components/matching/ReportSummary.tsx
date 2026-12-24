"use client";

import { Copy, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonStyles } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { cn } from "@/lib/cn";
import { BUCKET_LABELS, BUCKET_PILL, type Bucket, type MatchResult, type MatchTotals, rupees, showDate } from "@/lib/matching";
import { toast } from "@/lib/toast";

// The first version of the report (Module 4): the four counts, the money, and
// the results with their reasons. Module 5 builds the full Report page.

export const BUCKET_ORDER: Bucket[] = ["matched", "mismatch", "missing_in_2b", "only_in_2b"];

type Props = {
  clientName: string;
  clientHref: string;
  monthLabel: string;
  isSample?: boolean;
  totals: MatchTotals;
  stale?: boolean;
  filesHref: string;
  finishedAt?: string | null;
  // filter + list, drawn by the caller (real page pages through the API)
  bucket: Bucket | null;
  onBucket: (bucket: Bucket | null) => void;
  results: MatchResult[];
  loading?: boolean;
  footer?: ReactNode;
};

const copyMessage = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Message copied. Paste it into an email or WhatsApp.");
  } catch {
    toast.error("Couldn’t copy. Select the text and copy it yourself.");
  }
};

export const ReportSummary = ({ clientName, clientHref, monthLabel, isSample, totals, stale, filesHref, finishedAt, bucket, onBucket, results, loading, footer }: Props) => (
  <>
    <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-subtle">
      <Link href={clientHref} className="text-brand hover:text-brand-hover">
        {clientName}
      </Link>
      <span aria-hidden="true">/</span>
      <span className="font-semibold text-ink" aria-current="page">
        {monthLabel}
      </span>
    </nav>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="heading text-2xl font-bold [overflow-wrap:anywhere] sm:text-[30px]">
          Report
          <span className="ml-2.5 inline-block rounded-full border border-brand-soft bg-brand-tint px-2.5 py-0.5 align-middle font-sans text-xs font-semibold tracking-normal text-brand-hover">
            First version
          </span>
          {isSample && (
            <span className="ml-2 inline-block rounded-full border border-warn-line bg-warn-bg px-2.5 py-0.5 align-middle font-sans text-xs font-semibold tracking-normal text-warn">
              Sample data
            </span>
          )}
        </h1>
        <p className="mt-1.5 text-sm text-subtle">
          {finishedAt ? `Matched ${new Date(finishedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. ` : ""}
          Filters, Excel export and share links come in the next update.
        </p>
      </div>
      <Link href={filesHref} className={buttonStyles("secondary", "md", "text-sm")}>
        Back to the files
      </Link>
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

    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Money label="Safe to claim" value={totals.safeToClaim} note="ITC from matched invoices" tone="ok" delay={0} />
      <Money
        label="Credit at risk"
        value={totals.atRisk}
        note={totals.suppliersToContact ? `${totals.suppliersToContact} supplier${totals.suppliersToContact === 1 ? "" : "s"} to contact` : "Nothing to chase"}
        tone={totals.atRisk > 0 ? "bad" : "ok"}
        delay={0.05}
      />
      <div className="animate-fade-up rounded-2xl border border-line bg-white p-5 sm:col-span-2 lg:col-span-1" style={{ animationDelay: "0.1s" }}>
        <p className="text-sm text-subtle">Bills compared</p>
        <p className="heading tabular mt-1 text-[28px] font-bold">{totals.billsCompared}</p>
        <p className="mt-1 text-[13px] text-subtle">
          against {totals.invoicesCompared} GSTR-2B invoices
          {totals.duplicates > 0 && ` · ${totals.duplicates} duplicate${totals.duplicates === 1 ? "" : "s"} counted once`}
        </p>
      </div>
    </div>

    {(totals.itcNotAvailable > 0 || totals.notUsed.b2ba + totals.notUsed.cdnr > 0) && (
      <ul className="mt-4 flex flex-col gap-1.5 text-[13px] text-subtle">
        {totals.itcNotAvailable > 0 && <li>• {rupees(totals.itcNotAvailable)} matched, but GSTR-2B says the ITC isn’t available. It isn’t counted as safe to claim.</li>}
        {totals.notUsed.cdnr > 0 && <li>• {totals.notUsed.cdnr} credit/debit note{totals.notUsed.cdnr === 1 ? "" : "s"} in GSTR-2B not matched yet (a later update).</li>}
        {totals.notUsed.b2ba > 0 && <li>• {totals.notUsed.b2ba} amended invoice{totals.notUsed.b2ba === 1 ? "" : "s"} (B2BA) in GSTR-2B not matched yet. Bills they affect are flagged below.</li>}
      </ul>
    )}

    <section className="mt-6 animate-fade-up rounded-2xl border border-line bg-white" style={{ animationDelay: "0.15s" }}>
      <div role="tablist" aria-label="Show" className="flex gap-1 overflow-x-auto border-b border-line p-2 [scrollbar-width:none]">
        <Tab on={bucket === null} onClick={() => onBucket(null)} label="All" count={BUCKET_ORDER.reduce((sum, key) => sum + totals.counts[key], 0)} />
        {BUCKET_ORDER.map((key) => (
          <Tab key={key} on={bucket === key} onClick={() => onBucket(key)} label={BUCKET_LABELS[key]} count={totals.counts[key]} />
        ))}
      </div>

      <div aria-busy={loading} className={cn("transition-opacity", loading && "opacity-60")}>
        {results.length === 0 && !loading ? (
          <p className="p-6 text-center text-sm text-subtle">Nothing here.</p>
        ) : (
          <ul className="divide-y divide-line">
            {results.map((row) => (
              <ResultRow key={row.id} row={row} />
            ))}
          </ul>
        )}
      </div>
      {footer}
    </section>
  </>
);

const Money = ({ label, value, note, tone, delay }: { label: string; value: number; note: string; tone: "ok" | "bad"; delay: number }) => (
  <div className="animate-fade-up rounded-2xl border border-line bg-white p-5" style={{ animationDelay: `${delay}s` }}>
    <p className="flex items-center gap-2 text-sm text-subtle">
      <span aria-hidden="true" className={cn("size-2 rounded-full", tone === "ok" ? "bg-ok-dot" : "bg-bad-dot")} />
      {label}
    </p>
    <p className={cn("heading tabular mt-1 text-[28px] font-bold", tone === "bad" && value > 0 && "text-bad")}>{rupees(value)}</p>
    <p className="mt-1 text-[13px] text-subtle">{note}</p>
  </div>
);

const Tab = ({ on, onClick, label, count }: { on: boolean; onClick: () => void; label: string; count: number }) => (
  <button
    type="button"
    role="tab"
    aria-selected={on}
    onClick={onClick}
    className={cn(
      "flex flex-none cursor-pointer items-center gap-1.5 rounded-[9px] px-3 py-2 text-[13px] font-semibold whitespace-nowrap transition",
      on ? "bg-brand-tint text-brand-hover" : "text-subtle hover:bg-canvas",
    )}
  >
    {label}
    <span className={cn("tabular rounded-full px-1.5 text-[11px]", on ? "bg-white" : "bg-[#F2F4F7]")}>{count}</span>
  </button>
);

const ResultRow = ({ row }: { row: MatchResult }) => (
  <li className={cn("flex flex-wrap gap-x-5 gap-y-2 px-5 py-4", !row.counted && "bg-canvas/60")}>
    <div className="min-w-0 flex-[1_1_220px]">
      <p className="font-semibold [overflow-wrap:anywhere]">{row.supplierName ?? "Unknown supplier"}</p>
      <p className="mt-0.5 font-mono text-[12px] text-subtle">{row.supplierGstin ?? "No GSTIN"}</p>
      <p className="mt-1 text-[13px] text-muted">
        <span className="font-mono">{row.invoiceNo ?? "No invoice number"}</span>
        {row.invoiceDate && <span> · {showDate(row.invoiceDate)}</span>}
      </p>
    </div>
    <div className="min-w-0 flex-[2_1_320px]">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={BUCKET_PILL[row.bucket]} label={BUCKET_LABELS[row.bucket]} />
        {row.confidence === "medium" && <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-semibold text-subtle">Check by eye</span>}
        {!row.counted && <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-semibold text-subtle">Not counted</span>}
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-body">{row.reasonText}</p>
      {row.flags.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-0.5 text-[13px] text-subtle">
          {row.flags.map((flag) => (
            <li key={flag.code}>• {flag.text}</li>
          ))}
        </ul>
      )}
      {row.supplierMessage && (
        <button
          type="button"
          onClick={() => void copyMessage(row.supplierMessage ?? "")}
          className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line-input px-2.5 py-1.5 text-[13px] font-semibold text-ink transition hover:bg-canvas active:scale-[0.98]"
        >
          <Copy size={14} aria-hidden="true" />
          Copy message to supplier
        </button>
      )}
    </div>
    <div className="flex flex-[0_0_auto] flex-col items-end text-right max-sm:w-full max-sm:flex-row max-sm:justify-between max-sm:text-left">
      <p className="text-[12px] text-subtle">GST books / 2B</p>
      <p className="tabular text-sm font-semibold">
        {row.bookTax === null ? "–" : rupees(row.bookTax)} / {row.portalTax === null ? "–" : rupees(row.portalTax)}
      </p>
      {row.amountAtRisk > 0 && <p className="tabular text-[13px] font-semibold text-bad">{rupees(row.amountAtRisk)} at risk</p>}
    </div>
  </li>
);
