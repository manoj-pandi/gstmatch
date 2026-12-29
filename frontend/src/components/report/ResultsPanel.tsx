"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { RESULT_FLAGS, RESULT_SORTS, RESULT_TABS, type ReportQuery, type ReportResult, type ResultFlag, type ResultTab } from "@/lib/reports";
import { RESULT_GRID, ResultRow } from "./ResultRow";

// The list part of the Report: tabs with counts, search, sort, flag filters,
// the rows and Previous/Next. It only shows and reports changes; the page
// decides where the rows come from (the API, or the sample data).

type Props = {
  query: ReportQuery;
  onQuery: (change: Partial<ReportQuery>) => void;
  tabCounts: Record<ResultTab, number>;
  results: ReportResult[];
  total: number;
  pageSize: number;
  pages: number;
  loading?: boolean;
};

export const ResultsPanel = ({ query, onQuery, tabCounts, results, total, pageSize, pages, loading }: Props) => {
  const [openId, setOpenId] = useState<string | null>(null);

  // search box: typed text waits a moment before it searches
  const [text, setText] = useState(query.q);
  const [seenQ, setSeenQ] = useState(query.q);
  if (query.q !== seenQ) {
    // the URL changed (back button, a link): show its search
    setSeenQ(query.q);
    setText(query.q);
  }
  useEffect(() => {
    if (text.trim() === query.q) return;
    const timer = window.setTimeout(() => onQuery({ q: text.trim(), page: 1 }), 350);
    return () => window.clearTimeout(timer);
  }, [text, query.q, onQuery]);

  // tabs scroll sideways on narrow screens; a fade shows there's more on that side
  const tabsRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  useEffect(() => {
    const strip = tabsRef.current;
    if (!strip) return;
    const measure = () => {
      const left = strip.scrollLeft > 2;
      const right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2;
      setFade((current) => (current.left === left && current.right === right ? current : { left, right }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    strip.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener("scroll", measure);
    };
  }, []);
  // keep the picked tab in view (e.g. Duplicates, opened from a link)
  useEffect(() => {
    // sideways only: scrollIntoView would also move the page
    const strip = tabsRef.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !tab) return;
    const start = tab.offsetLeft;
    const end = start + tab.offsetWidth;
    if (start < strip.scrollLeft) strip.scrollLeft = start - 16;
    else if (end > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = end - strip.clientWidth + 16;
  }, [query.tab]);

  const toggleFlag = (flag: ResultFlag) =>
    onQuery({ flags: query.flags.includes(flag) ? query.flags.filter((item) => item !== flag) : [...query.flags, flag], page: 1 });

  const first = total === 0 ? 0 : (query.page - 1) * pageSize + 1;
  const last = Math.min(total, query.page * pageSize);
  const filtered = Boolean(query.q) || query.flags.length > 0;

  return (
    <section aria-label="Bills" className="mt-5 animate-fade-up overflow-hidden rounded-2xl border border-line bg-white print:hidden" style={{ animationDelay: "0.15s" }}>
      <div className="relative border-b border-line">
      <div ref={tabsRef} role="tablist" aria-label="Filter by status" className="flex gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden">
        {RESULT_TABS.map((tab) => {
          const on = query.tab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                setOpenId(null);
                onQuery({ tab: tab.key, page: 1 });
              }}
              className={cn(
                "flex flex-none cursor-pointer items-center gap-2 border-b-2 px-3 py-3.5 text-sm font-semibold whitespace-nowrap transition-colors",
                on ? "border-brand text-ink" : "border-transparent text-subtle hover:text-ink",
                tab.key === "duplicates" && "ml-auto",
              )}
            >
              {tab.label}
              <span className={cn("tabular rounded-full px-2 py-0.5 text-xs", on ? "bg-ink text-white" : "bg-[#F2F4F7] text-body")}>{tabCounts[tab.key]}</span>
            </button>
          );
        })}
      </div>
        <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 left-0 w-10 bg-linear-to-r from-white to-transparent transition-opacity duration-200", fade.left ? "opacity-100" : "opacity-0")} />
        <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-white to-transparent transition-opacity duration-200", fade.right ? "opacity-100" : "opacity-0")} />
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3 sm:px-5">
        <label className="relative min-w-0 flex-[1_1_240px]">
          <span className="sr-only">Search supplier, GSTIN or invoice number</span>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search supplier, GSTIN or invoice no."
            maxLength={100}
            className="w-full rounded-[10px] border border-line-input bg-white py-2 pr-9 pl-9 text-sm placeholder:text-faint focus:border-brand focus:outline-none"
          />
          {text && (
            <button
              type="button"
              onClick={() => {
                setText("");
                onQuery({ q: "", page: 1 });
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-subtle hover:bg-canvas"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </label>
        <label className="flex items-center gap-2 text-sm text-subtle max-sm:flex-[1_1_100%]">
          Sort
          <select
            value={query.sort}
            onChange={(event) => onQuery({ sort: event.target.value as ReportQuery["sort"], page: 1 })}
            className="min-w-0 flex-1 cursor-pointer rounded-[10px] border border-line-input bg-white px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
          >
            {RESULT_SORTS.map((sort) => (
              <option key={sort.key} value={sort.key}>
                {sort.label}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Show only" className="flex flex-[1_1_100%] flex-wrap gap-1.5">
          {RESULT_FLAGS.map((flag) => {
            const on = query.flags.includes(flag.key);
            return (
              <button
                key={flag.key}
                type="button"
                aria-pressed={on}
                title={flag.hint}
                onClick={() => toggleFlag(flag.key)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors",
                  on ? "border-ink bg-ink text-white" : "border-line-input bg-white text-body hover:bg-canvas",
                )}
              >
                {flag.label}
              </button>
            );
          })}
          {filtered && (
            <button
              type="button"
              onClick={() => {
                setText("");
                onQuery({ q: "", flags: [], page: 1 });
              }}
              className="cursor-pointer px-2 py-1.5 text-[13px] font-semibold text-brand hover:text-brand-hover"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <div
          className={cn(
            "hidden gap-3 bg-[#F9FAFB] px-5 py-2.5 text-xs font-semibold tracking-wider text-subtle uppercase sm:grid",
            RESULT_GRID,
          )}
        >
          <span>Status</span>
          <span>Supplier</span>
          <span>Your bill</span>
          <span>In GSTR-2B</span>
          <span className="text-right">GST</span>
          <span />
        </div>
        <div aria-busy={loading} className={cn("transition-opacity", loading && "opacity-55")}>
          {results.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-subtle">
              {loading ? "Loading…" : filtered ? "No bills match these filters." : query.tab === "duplicates" ? "No duplicate bills. Nice." : "Nothing here."}
            </p>
          ) : (
            <ul key={`${query.tab}|${query.page}|${query.sort}`}>
              {results.map((row, index) => (
                <ResultRow key={row.id} row={row} index={index} open={openId === row.id} onToggle={() => setOpenId(openId === row.id ? null : row.id)} />
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF0F3] px-4 py-3.5 text-[13px] text-subtle sm:px-5">
        <span className="tabular">{total === 0 ? "No rows" : `Showing ${first}–${last} of ${total} rows`}</span>
        <span className="flex gap-1.5">
          <PageButton disabled={query.page <= 1 || loading} onClick={() => onQuery({ page: query.page - 1 })}>
            Previous
          </PageButton>
          <PageButton disabled={query.page >= pages || loading} onClick={() => onQuery({ page: query.page + 1 })}>
            Next
          </PageButton>
        </span>
      </div>
    </section>
  );
};

const PageButton = ({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: string }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="cursor-pointer rounded-lg border border-line-input bg-white px-3 py-1.5 text-[13px] font-semibold text-ink transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-50"
  >
    {children}
  </button>
);
