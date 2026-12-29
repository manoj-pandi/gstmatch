"use client";

import { Check, Download, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonStyles } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import type { ReportList, ReportRow, ReportStatus } from "@/lib/reports";

// Reports (Reports.dc.html): every month of one client, newest first, with what
// was at risk when it was matched and what is still at risk now (bills that a
// later GSTR-2B has count as resolved).

type Filter = "all" | "needs" | "settled";

const NEEDS: ReportStatus[] = ["needs_action", "stale", "failed"];
const SETTLED: ReportStatus[] = ["all_settled", "report_ready"];

const STATUS_STYLE: Record<ReportStatus, { icon: string; className: string }> = {
  needs_action: { icon: "!", className: "bg-warn-bg text-warn" },
  stale: { icon: "↻", className: "bg-warn-bg text-warn" },
  failed: { icon: "×", className: "bg-bad-bg text-bad" },
  all_settled: { icon: "✓", className: "bg-ok-bg text-ok" },
  report_ready: { icon: "✓", className: "bg-ok-bg text-ok" }, // "Settled · N only in GSTR-2B"
  matching: { icon: "•", className: "bg-info-bg text-info" },
  files_uploaded: { icon: "•", className: "bg-[#F2F4F7] text-body" },
  not_started: { icon: "•", className: "bg-[#F2F4F7] text-subtle" },
};

type Props = {
  list: ReportList;
  isSample?: boolean;
  newHref: string;
  hrefOf: (row: ReportRow) => string;
  onDownload: (row: ReportRow) => Promise<boolean>;
};

// Below 860px of page width each month is a stacked card; the table needs the room.
const GRID = "@min-[860px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_170px_170px_120px] @min-[1050px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_120px_130px_170px_120px]";

export const ReportsView = ({ list, isSample, newHref, hrefOf, onDownload }: Props) => {
  const [filter, setFilter] = useState<Filter>("all");
  const { summary, months } = list;
  const shown = months.filter((row) => filter === "all" || (filter === "needs" ? NEEDS : SETTLED).includes(row.status));
  const counts = { all: months.length, needs: months.filter((row) => NEEDS.includes(row.status)).length, settled: months.filter((row) => SETTLED.includes(row.status)).length };
  const bars = months.filter((row) => row.hasResults).slice(0, 6).reverse();
  const maxRisk = Math.max(1, ...bars.map((row) => row.atRiskMatched));

  // sized by the page width, not the screen: the full sidebar at 1024px leaves less room than a tablet
  return (
    <div className="@container">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-subtle">
            {list.client.name}
            {isSample && <span className="font-semibold text-warn"> · Sample data</span>}
          </p>
          <h1 className="heading mt-1 text-2xl font-bold sm:text-[30px]">Reports</h1>
          <p className="mt-1.5 text-[15px] text-subtle">One reconciliation per month. Open one to see every bill, share it, or download it.</p>
        </div>
        <Link href={newHref} className={buttonStyles("primary", "md", "px-4 py-2.5 text-sm max-sm:w-full")}>
          <Plus size={16} aria-hidden="true" />
          New reconciliation
        </Link>
      </div>

      <section aria-label="Summary" className="mt-5 flex flex-wrap items-stretch gap-3.5">
        <div className="grid min-w-0 flex-[2_1_420px] grid-cols-2 gap-2.5 sm:gap-3.5 @min-[1000px]:grid-cols-4">
          <SumCard label="Months checked" value={String(summary.monthsChecked)} note={summary.range || "None yet"} />
          <SumCard label="Credit claimed safely" value={formatINR(summary.safeToClaim)} note="matched with GSTR-2B" />
          <SumCard label="Won back" value={formatINR(summary.wonBack)} note="filed late, found in a later GSTR-2B" tone="ok" />
          <SumCard
            label="Still at risk"
            value={formatINR(summary.stillAtRisk)}
            note={summary.atRiskMonths.length === 0 ? "nothing to chase" : summary.atRiskMonths.length === 1 ? `all from ${summary.atRiskMonths[0]}` : `across ${summary.atRiskMonths.length} months`}
            tone="warn"
          />
        </div>
        {bars.length > 0 && (
          <figure aria-label="Credit at risk when each month was matched" className="hidden min-w-0 flex-[1_1_260px] flex-col rounded-[14px] border border-line bg-white p-4 sm:flex">
            <figcaption className="text-[13px] text-subtle">At risk when matched</figcaption>
            <div className="mt-2.5 grid min-h-[92px] flex-1 items-end gap-3" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
              {bars.map((row, index) => (
                <div key={row.id} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className={cn("tabular text-[11px] font-semibold", row.atRiskNow > 0 ? "text-warn" : "text-subtle")}>{formatINR(row.atRiskMatched)}</span>
                  <span
                    className={cn("w-full max-w-[34px] origin-bottom animate-grow-y rounded-t-md rounded-b-[2px]", row.atRiskNow > 0 ? "bg-warn-dot" : "bg-brand-soft")}
                    style={{ height: `${Math.max(4, (row.atRiskMatched / maxRisk) * 64)}px`, animationDelay: `${0.1 + index * 0.08}s` }}
                  />
                  <span className="text-xs text-subtle">{row.monthLabel.slice(0, 3)}</span>
                </div>
              ))}
            </div>
          </figure>
        )}
      </section>

      <section className="mt-4.5 overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
          <div role="group" aria-label="Filter months" className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "All"],
                ["needs", "Needs action"],
                ["settled", "Settled"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors",
                  filter === key ? "border-ink bg-ink text-white" : "border-line-input bg-white text-body hover:bg-canvas",
                )}
              >
                {label} <span className="tabular opacity-70">{counts[key]}</span>
              </button>
            ))}
          </div>
          <span className="text-[13px] text-subtle">Newest first</span>
        </div>

        <div className={cn("hidden gap-4 bg-[#F9FAFB] px-5 py-2.5 text-xs font-semibold tracking-wider text-subtle uppercase @min-[860px]:grid", GRID)}>
          <span>Month</span>
          <span>Bills matched</span>
          <span className="hidden text-right @min-[1050px]:block">At risk when matched</span>
          <span className="text-right">At risk now</span>
          <span>Status</span>
          <span />
        </div>
        {shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-subtle">No months here.</p>
        ) : (
          <ul key={filter}>
            {shown.map((row, index) => (
              <MonthRow key={row.id} row={row} index={index} href={hrefOf(row)} onDownload={onDownload} />
            ))}
          </ul>
        )}
        <p className="border-t border-[#EEF0F3] px-5 py-3.5 text-[13px] text-subtle">
          When a supplier files a missing bill late, it shows up in a later month’s GSTR-2B. GSTMatch then counts it as won back on the month it came from.
        </p>
      </section>
    </div>
  );
};

const SumCard = ({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "ok" | "warn" }) => (
  <div
    className={cn(
      "animate-fade-up rounded-[14px] border p-3 transition-transform duration-200 hover:-translate-y-0.5 sm:p-4",
      tone === "ok" ? "border-ok-line bg-ok-bg text-ok" : tone === "warn" ? "border-warn-line bg-warn-bg text-warn" : "border-line bg-white",
    )}
  >
    <p className={cn("text-[13px]", !tone && "text-subtle")}>{label}</p>
    <p className="heading tabular mt-1.5 text-xl font-semibold sm:text-2xl">{value}</p>
    <p className={cn("mt-1.5 text-xs", !tone && "text-subtle")}>{note}</p>
  </div>
);

const MonthRow = ({ row, index, href, onDownload }: { row: ReportRow; index: number; href: string; onDownload: (row: ReportRow) => Promise<boolean> }) => {
  const [got, setGot] = useState(false);
  const [busy, setBusy] = useState(false);
  const style = STATUS_STYLE[row.status];
  const pct = row.bills > 0 ? (row.matched / row.bills) * 100 : 0;
  const when = row.matchedAt
    ? `Checked ${new Date(row.matchedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · ${row.bills} bill${row.bills === 1 ? "" : "s"}`
    : "Not matched yet";

  const download = async () => {
    setBusy(true);
    const ok = await onDownload(row);
    setBusy(false);
    if (ok) setGot(true);
  };

  return (
    <li
      className={cn("grid animate-slide-in grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t border-[#F2F4F7] px-4 py-3.5 sm:gap-4 sm:px-5 sm:py-4", GRID)}
      style={{ animationDelay: `${Math.min(index, 10) * 0.06}s` }}
    >
      <Link href={href} className="col-start-1 row-start-1 min-w-0 text-ink @min-[860px]:col-auto @min-[860px]:row-auto">
        <strong className="heading block text-base">{row.monthLabel}</strong>
        <span className="mt-0.5 block text-xs text-subtle">{when}</span>
      </Link>
      <div className="col-span-2 min-w-0 @min-[860px]:col-span-1">
        {row.hasResults ? (
          <>
            <div className="flex justify-between gap-2 text-[13px]">
              <span className="tabular">
                <strong>{row.matched}</strong> of {row.bills}
              </span>
              <span className="tabular text-subtle">{formatINR(row.safeToClaim)} safe</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F2F4F7]">
              <div className={cn("h-full origin-left animate-grow-x rounded-full", row.matched === row.bills ? "bg-ok-dot" : "bg-brand")} style={{ width: `${pct}%`, animationDelay: `${index * 0.06}s` }} />
            </div>
          </>
        ) : (
          <span className="text-[13px] text-subtle">–</span>
        )}
      </div>
      {/* what the match found that day; the next column subtracts bills filed late */}
      <span className="tabular hidden text-right text-[15px] text-body @min-[1050px]:block">{row.hasResults ? formatINR(row.atRiskMatched) : "–"}</span>
      <div className="tabular col-start-2 row-start-1 text-right @min-[860px]:col-auto @min-[860px]:row-auto">
        <strong className={cn("text-[15px]", row.atRiskNow > 0 ? "text-warn" : "text-ink")}>{row.hasResults ? formatINR(row.atRiskNow) : "–"}</strong>
        {row.hasResults && row.atRiskMatched !== row.atRiskNow && (
          <span className="block text-xs text-subtle @min-[1050px]:hidden">was {formatINR(row.atRiskMatched)} when matched</span>
        )}
        {row.resolvedAmount > 0 && (
          <span className="block text-xs text-ok">
            {formatINR(row.resolvedAmount)} resolved in {row.resolvedIn.map((month) => month.split(" ")[0]).join(", ")}
          </span>
        )}
      </div>
      <span className={cn("col-start-1 row-start-3 inline-flex items-center gap-1.5 justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap @min-[860px]:col-auto @min-[860px]:row-auto", style.className)}>
        <span aria-hidden="true">{style.icon}</span>
        {row.statusLabel}
      </span>
      <div className="col-start-2 row-start-3 flex justify-end gap-1.5 @min-[860px]:col-auto @min-[860px]:row-auto">
        {row.hasResults && (
          <button
            type="button"
            onClick={() => void download()}
            disabled={busy}
            aria-label={`Download Excel for ${row.monthLabel}`}
            title="Download Excel"
            className={cn(
              "inline-flex size-9 cursor-pointer items-center justify-center rounded-[9px] border border-line-input bg-white transition hover:bg-canvas disabled:opacity-60",
              got ? "text-ok" : "text-body",
            )}
          >
            {got ? <Check size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          </button>
        )}
        <Link href={href} className="inline-flex items-center rounded-[9px] bg-brand-tint px-3.5 py-2 text-[13px] font-semibold text-brand-hover transition hover:bg-brand-soft/60">
          Open
        </Link>
      </div>
    </li>
  );
};
