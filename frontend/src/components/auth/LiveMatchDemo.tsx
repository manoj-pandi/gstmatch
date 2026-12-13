"use client";

import { useLoopingClock } from "@/hooks/useLoopingClock";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/cn";

// A small sample reconciliation that plays on a loop beside the login form,
// so people see what the product does before they sign up.

const LOOP_MS = 10_000;
const FIRST_ROW_AT = 300; // ms
const ROW_GAP = 900; // a new row every 0.9 s
const MATCH_DELAY = 600; // a row gets its result 0.6 s after it appears

type Result = "ok" | "warn" | "bad";

const RESULT_STYLES: Record<Result, { mark: string; color: string; border: string }> = {
  ok: { mark: "✓", color: "bg-ok-dot", border: "border-ok-dot/40" },
  warn: { mark: "!", color: "bg-warn-dot", border: "border-warn-dot/40" },
  bad: { mark: "×", color: "bg-bad-dot", border: "border-bad-dot/40" },
};

// one row = your bill, the GSTR-2B row, the result, GST safe, GST at risk
const PAIRS: { bill: string; inPortal: string; result: Result; safe: number; atRisk: number }[] = [
  { bill: "ABC Paints · ₹18,000", inPortal: "ABC Paints · ₹18,000", result: "ok", safe: 18000, atRisk: 0 },
  { bill: "Sakthi Pipes · ₹3,960", inPortal: "Sakthi Pipes · ₹3,960", result: "ok", safe: 3960, atRisk: 0 },
  { bill: "KL Cement · ₹9,000", inPortal: "KL Cement · ₹900", result: "warn", safe: 900, atRisk: 8100 },
  { bill: "Velan · ₹3,330.40", inPortal: "Velan · ₹3,330.00", result: "ok", safe: 3330, atRisk: 0 },
  { bill: "XYZ Tools · ₹5,000", inPortal: "not filed", result: "bad", safe: 0, atRisk: 5000 },
];

export function LiveMatchDemo() {
  const { ms, reducedMotion } = useLoopingClock(LOOP_MS);
  const time = reducedMotion ? 8000 : ms; // reduced motion: show the finished state

  // work out what each row looks like at this moment
  const rows = PAIRS.map((pair, index) => ({
    ...pair,
    isShown: time >= FIRST_ROW_AT + index * ROW_GAP,
    isDone: time >= FIRST_ROW_AT + MATCH_DELAY + index * ROW_GAP,
  }));

  // totals only count rows that already have their result
  const doneRows = rows.filter((row) => row.isDone);
  const safe = doneRows.reduce((sum, row) => sum + row.safe, 0);
  const atRisk = doneRows.reduce((sum, row) => sum + row.atRisk, 0);
  const doneCount = doneRows.length;
  const isFinished = doneCount === PAIRS.length;

  return (
    <div className="relative rounded-[18px] border border-line bg-white p-4.5 shadow-[0_40px_80px_-40px_rgba(79,70,229,0.45)] short:p-3.5">
      <div className="flex items-center justify-between gap-2.5 text-[13px]">
        <span className="text-subtle">
          Sri Murugan Hardware · Nov 2026 · <span className="font-semibold text-[#B54708]">Sample</span>
        </span>
        <span className={cn("tabular flex-none font-semibold whitespace-nowrap", isFinished ? "text-[#B54708]" : "text-brand")}>
          {isFinished ? "2 issues · 2 messages ready" : `Matching ${doneCount} / ${PAIRS.length}…`}
        </span>
      </div>

      <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)_56px_minmax(0,1fr)] text-xs font-semibold text-faint short:mt-2.5">
        <span>YOUR BILLS</span>
        <span />
        <span>GSTR-2B</span>
      </div>

      <div className="mt-2 flex min-h-54 flex-col gap-2 short:min-h-0 short:gap-1.5">
        {rows.map((row) => {
          const style = RESULT_STYLES[row.result];
          const box = cn(
            "truncate rounded-[10px] border bg-[#F9FAFB] px-2.75 py-2.25 text-[13px] transition-colors duration-400 short:py-1.5",
            row.isDone ? style.border : "border-line",
          );
          return (
            <div
              key={row.bill}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_56px_minmax(0,1fr)] items-center transition-opacity duration-400",
                row.isShown ? "opacity-100" : "opacity-15",
              )}
            >
              <span className={box}>{row.bill}</span>

              {/* the wire between the two boxes fills in, then the result pops up */}
              <span className="relative flex h-5.5 items-center justify-center">
                <span className="absolute inset-x-1 top-1/2 h-0.5 bg-line" />
                <span
                  className={cn("absolute top-1/2 left-1 h-0.5 max-w-[calc(100%-8px)] transition-[width] duration-500", style.color)}
                  style={{ width: row.isDone ? "100%" : row.isShown ? "40%" : "0%" }}
                />
                {row.isDone && (
                  <span className={cn("relative inline-flex size-5 animate-pop items-center justify-center rounded-full text-xs font-extrabold text-white", style.color)}>
                    {style.mark}
                  </span>
                )}
              </span>

              <span className={cn(box, row.result === "bad" ? "text-bad" : "text-ink")}>{row.inPortal}</span>
            </div>
          );
        })}
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5 short:mt-2.5">
        <div className="rounded-xl border border-ok-line bg-ok-bg p-3 short:py-2">
          <p className="text-xs text-ok">Safe to claim</p>
          <p className="heading tabular mt-0.5 text-[22px] font-bold short:text-lg">{formatINR(safe)}</p>
        </div>
        <div className="rounded-xl border border-warn-line bg-warn-bg p-3 short:py-2">
          <p className="text-xs text-warn">At risk</p>
          <p className="heading tabular mt-0.5 text-[22px] font-bold short:text-lg text-warn">{formatINR(atRisk)}</p>
        </div>
      </div>
    </div>
  );
}
