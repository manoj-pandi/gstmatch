"use client";

import { Eye, FileDown } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import type { ClientView as View } from "@/lib/reports";

// The view-only report for the business owner (ClientView.dc.html): the shared
// link, the accountant's preview, and the PDF (the browser's "Save as PDF").
//
// Printing: buttons and banners hide, the page is A4, and a small header with
// the client, GSTIN and month repeats at the top of every page. The repeat uses
// a table header group, which Chrome and Edge print on each page.

type Props = {
  view: View;
  isSample?: boolean;
  // shown above the page on screen only (the accountant's preview)
  banner?: ReactNode;
  // ?print=1: open the print dialog once the page is drawn
  autoPrint?: boolean;
};

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const ClientView = ({ view, isSample, banner, autoPrint }: Props) => {
  const { numbers } = view;
  const total = numbers.safeToClaim + numbers.atRisk;
  const safePct = total > 0 ? Math.round((numbers.safeToClaim / total) * 100) : 100;
  const printed = useRef(false);

  // the browser prints the title in the page header and uses it as the PDF's file name
  useEffect(() => {
    const before = document.title;
    document.title = `GST credit report – ${view.client.name} – ${view.monthLabel}`;
    return () => {
      document.title = before;
    };
  }, [view.client.name, view.monthLabel]);

  useEffect(() => {
    if (!autoPrint || printed.current) return;
    printed.current = true;
    // wait for the fonts, so the PDF isn't printed in a fallback font
    let timer = 0;
    void document.fonts.ready.then(() => {
      timer = window.setTimeout(() => window.print(), 300);
    });
    return () => window.clearTimeout(timer);
  }, [autoPrint]);

  return (
    <div className="min-h-screen bg-canvas text-ink print:min-h-0 print:bg-white">
      {banner && <div className="print:hidden">{banner}</div>}

      {/* a real <table>: Chrome and Edge repeat a <thead> on every printed page, but not a div styled as one */}
      <table className="w-full table-fixed border-collapse">
        <thead className="hidden print:table-header-group">
          <tr>
            <td className="p-0 print:pb-4">
              <div className="flex items-center justify-between border-b border-line pb-2 text-[11px] text-subtle">
                <span>
                  <strong className="text-ink">{view.client.name}</strong> · GSTIN {view.client.gstin}
                </span>
                <span>GST credit report · {view.monthLabel}</span>
              </div>
            </td>
          </tr>
        </thead>

        <tbody>
          <tr>
            <td className="p-0 align-top">
              <header className="border-b border-line bg-white print:hidden">
                <div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true" className="flex-none">
                      <rect width="32" height="32" rx="9" fill="#4F46E5" />
                      <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold [overflow-wrap:anywhere]">{view.client.name}</p>
                      <p className="tabular text-xs text-subtle">
                        GSTIN {view.client.gstin}
                        {view.sharedBy ? ` · Shared by ${view.sharedBy}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 max-sm:w-full">
                    {isSample && <span className="rounded-full bg-warn-bg px-2.5 py-1 text-xs font-semibold text-warn">Sample data</span>}
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-2.5 py-1 text-xs font-semibold text-body">
                      <Eye size={14} aria-hidden="true" />
                      View only
                    </span>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-brand px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover active:scale-[0.98] max-sm:ml-auto"
                    >
                      <FileDown size={16} aria-hidden="true" />
                      Download PDF
                    </button>
                  </div>
                </div>
              </header>

              <main className="mx-auto max-w-[1080px] px-4 pt-7 pb-12 sm:px-6 sm:pt-8 print:max-w-none print:p-0">
                <p className="text-[15px] text-subtle">
                  <span className="mr-2 rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand-hover print:hidden">Shared report</span>
                  GST credit report · {view.monthLabel}
                </p>

                <section className="mt-3 flex animate-fade-up flex-wrap items-center gap-8 rounded-[22px] bg-[linear-gradient(135deg,#4F46E5,#6366F1_60%,#818CF8)] p-6 text-white sm:p-8 print:break-inside-avoid print:rounded-xl print:p-6">
                  <div className="min-w-0 flex-[1_1_420px]">
                    <h1 className="heading text-[28px] leading-tight font-bold sm:text-4xl print:text-[26px]">
                      {numbers.atRisk > 0 ? `${formatINR(numbers.atRisk)} of your tax credit is at risk.` : `All of your tax credit for ${view.monthLabel} is safe to claim.`}
                    </h1>
                    <p className="mt-3 text-base leading-relaxed text-[#E0E7FF]">
                      {numbers.atRisk > 0
                        ? `${plural(view.suppliers.length, "supplier")} need${view.suppliers.length === 1 ? "s" : ""} to correct or file a bill. Once they do, in their next GSTR-1, this credit comes back.`
                        : "Every bill in your books matches what your suppliers filed, or doesn’t need a supplier fix."}
                    </p>
                  </div>
                  <div className="min-w-0 flex-[1_1_300px] rounded-2xl border border-white/25 bg-white/15 p-5">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-[#E0E7FF]">Safe to claim now</span>
                      <strong className="tabular">{formatINR(numbers.safeToClaim)}</strong>
                    </div>
                    <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
                      <div className="animate-grow-x origin-left bg-white" style={{ width: `${safePct}%` }} />
                      <div className="animate-grow-x origin-left bg-[#FBBF24]" style={{ width: `${100 - safePct}%`, animationDelay: "0.4s" }} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-4 text-[13px] text-[#E0E7FF]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-[3px] bg-white" /> Safe {safePct}%
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-[3px] bg-[#FBBF24]" /> At risk {100 - safePct}%
                      </span>
                    </div>
                  </div>
                </section>

                <div className="mt-5 flex flex-wrap items-start gap-5 print:block">
                  <section className="min-w-0 flex-[3_1_480px] rounded-[18px] border border-line bg-white p-5 sm:p-6 print:border-0 print:p-0 print:pt-4">
                    <h2 className="heading text-xl font-semibold">Need a supplier fix</h2>
                    {view.suppliers.length === 0 ? (
                      <p className="mt-3 text-sm text-subtle">Nothing to fix this month.</p>
                    ) : (
                      <ol className="mt-4 flex flex-col gap-3">
                        {view.suppliers.map((supplier, index) => (
                          <li
                            key={`${supplier.name}-${index}`}
                            className="flex animate-fade-up gap-3.5 rounded-[14px] border border-[#EEF0F3] p-4 print:break-inside-avoid"
                            style={{ animationDelay: `${0.1 + Math.min(index, 8) * 0.05}s` }}
                          >
                            <span
                              className={cn(
                                "heading inline-flex size-9 flex-none items-center justify-center rounded-[10px] font-bold",
                                supplier.kind === "mismatch" ? "bg-warn-bg text-warn" : "bg-bad-bg text-bad",
                              )}
                            >
                              {index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap justify-between gap-2.5">
                                <strong className="text-[15px] [overflow-wrap:anywhere]">{supplier.name}</strong>
                                {supplier.amountAtRisk > 0 ? (
                                  <strong className={cn("tabular", supplier.kind === "mismatch" ? "text-warn" : "text-bad")}>{formatINR(supplier.amountAtRisk)}</strong>
                                ) : (
                                  // the books show less GST than the supplier filed: nothing lost, but the bill may be wrong
                                  <span className="text-right text-[13px] font-semibold text-muted">No credit at risk · check your bill</span>
                                )}
                              </div>
                              {supplier.gstin && <p className="tabular font-mono text-xs text-subtle">{supplier.gstin}</p>}
                              <ul className="mt-1 flex flex-col gap-0.5 text-sm leading-relaxed text-muted">
                                {supplier.lines.map((line) => (
                                  <li key={line}>{line}</li>
                                ))}
                              </ul>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>

                  <aside className="flex min-w-0 flex-[2_1_300px] flex-col gap-5 print:mt-5 print:grid print:grid-cols-2">
                    <section className="rounded-[18px] border border-line bg-white p-5 sm:p-6 print:break-inside-avoid">
                      <h2 className="heading text-lg font-semibold">This month in numbers</h2>
                      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-3 text-sm">
                        <dt className="text-subtle">Bills in your books</dt>
                        <dd className="tabular font-semibold">{numbers.billsInBooks}</dd>
                        <dt className="text-subtle">Matched with GSTR-2B</dt>
                        <dd className="tabular font-semibold text-ok">{numbers.matched}</dd>
                        <dt className="text-subtle">Need a supplier fix</dt>
                        <dd className="tabular font-semibold text-warn">{numbers.needFix}</dd>
                        <dt className="text-subtle">In GSTR-2B, not in your books</dt>
                        <dd className="tabular font-semibold text-info">{numbers.onlyIn2b}</dd>
                        {numbers.resolved > 0 && (
                          <>
                            <dt className="text-subtle">Filed late, found in a later month</dt>
                            <dd className="tabular font-semibold text-ok">{numbers.resolved}</dd>
                          </>
                        )}
                      </dl>
                    </section>
                    <section className="rounded-[18px] border border-line bg-white p-5 sm:p-6 print:break-inside-avoid">
                      <h2 className="heading text-lg font-semibold">About this link</h2>
                      <p className="mt-2 text-sm leading-relaxed text-muted">
                        {view.expiresAt
                          ? `You can view and download this report. Nothing here can be changed. The link stops working on ${longDate(view.expiresAt)}.`
                          : "When this report is shared, the link is view-only: nothing can be changed, and it stops working after 30 days."}
                      </p>
                    </section>
                  </aside>
                </div>

                <p className="mt-8 text-center text-xs text-faint">
                  Made with GSTMatch{view.matchedAt ? ` · matched ${longDate(view.matchedAt)}` : ""}
                  {view.sharedBy ? ` · shared by ${view.sharedBy}` : ""}
                </p>
              </main>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};
