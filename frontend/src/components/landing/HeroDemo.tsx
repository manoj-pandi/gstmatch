"use client";

import { StatusPill, type MatchStatus } from "@/components/ui/StatusPill";
import { useLoopingClock } from "@/hooks/useLoopingClock";
import { formatINR } from "@/lib/format";

// The whole demo replays every 10 seconds.
const LOOP_MS = 10_000;
const COUNT_UP_MS = 2_500; // numbers count up over the first 2.5 s

// Sample numbers (made-up business, same as the rest of the design).
const TOTAL_BILLS = 24;
const MATCHED_BILLS = 19;
const SAFE_TO_CLAIM = 184_600;
const AT_RISK = 24_800;
const SUPPLIERS_TO_CONTACT = 5;

// Each row appears at `showAt` milliseconds into the loop.
const ROWS: { status: MatchStatus; text: string; amount: string; showAt: number }[] = [
  { status: "matched", text: "ABC Paints · INV/2026/001", amount: "₹18,000", showAt: 2600 },
  { status: "mismatch", text: "KL Cement · GST ₹900 in 2B, ₹9,000 on bill", amount: "₹9,000", showAt: 3200 },
  { status: "missing", text: "XYZ Tools · supplier hasn’t filed yet", amount: "₹5,000", showAt: 3800 },
];
const REASON_SHOW_AT = 4600;

export function HeroDemo() {
  const { ms, reducedMotion } = useLoopingClock(LOOP_MS);

  // With reduced motion we jump straight to the finished picture.
  const time = reducedMotion ? 6000 : ms;
  const progress = Math.min(1, time / COUNT_UP_MS); // 0 → 1
  const matched = Math.round(MATCHED_BILLS * progress);
  const isCounting = progress < 1;

  return (
    <>
      {/* small cards floating around the mock */}
      <div
        aria-hidden="true"
        className="absolute -top-5.5 left-2 z-10 flex animate-float items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[13px] font-semibold shadow-[0_16px_30px_-16px_rgba(17,24,39,0.35)] sm:-left-6"
      >
        <span className="inline-flex size-6.5 items-center justify-center rounded-lg bg-brand-tint text-brand">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
          </svg>
        </span>
        AI read 6 bills
      </div>
      <div
        aria-hidden="true"
        className="absolute right-2 -bottom-3.5 z-10 animate-float rounded-xl bg-ink px-3 py-2 text-[13px] font-semibold text-white shadow-[0_16px_30px_-16px_rgba(17,24,39,0.5)] [animation-delay:-2s] sm:-right-5.5 sm:bottom-30"
      >
        5 supplier messages ready
      </div>

      <div className="relative overflow-hidden rounded-[20px] border border-line bg-white shadow-[0_30px_60px_-30px_rgba(17,24,39,0.35)]">
        {/* header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#EEF0F3] px-5 py-4.5">
          <div>
            <p className="text-[13px] text-subtle">
              Sri Murugan Hardware · Nov 2026 · <span className="font-semibold text-warn">Sample</span>
            </p>
            <p className="heading mt-0.5 text-[17px] font-semibold">Reconciliation</p>
          </div>
          <span
            className={`tabular flex-none rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
              isCounting ? "bg-brand-tint text-brand-hover" : "bg-ok-bg text-ok"
            }`}
          >
            {isCounting ? `Matching… ${matched} / ${TOTAL_BILLS}` : `Matched ${MATCHED_BILLS} / ${TOTAL_BILLS}`}
          </span>
        </div>

        {/* progress bar */}
        <div className="px-5">
          <div className="my-4 h-1.5 overflow-hidden rounded-full bg-[#EEF0F3]">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-150 ease-linear"
              style={{ width: `${(matched / TOTAL_BILLS) * 100}%` }}
            />
          </div>
        </div>

        {/* three totals */}
        <div className="grid grid-cols-3 gap-3 px-5 pb-4">
          <Stat label="Safe to claim" value={formatINR(SAFE_TO_CLAIM * progress)} />
          <Stat label="Credit at risk" value={formatINR(AT_RISK * progress)} warn />
          <Stat label="Suppliers to contact" value={String(Math.round(SUPPLIERS_TO_CONTACT * progress))} />
        </div>

        {/* result rows: each one mounts at its time, which plays its slide-in animation */}
        <div className="min-h-37.5 border-t border-[#EEF0F3]">
          {ROWS.filter((row) => time >= row.showAt).map((row) => (
            <div key={row.text} className="flex animate-slide-in items-center gap-3 border-b border-[#F2F4F7] px-5 py-3.5">
              <StatusPill status={row.status} className="animate-pop" />
              <span className="min-w-0 flex-1 text-sm">{row.text}</span>
              <span className="tabular text-sm font-semibold">{row.amount}</span>
            </div>
          ))}
        </div>

        {/* plain-language reason */}
        <div className="mx-5 mb-5 min-h-16.5 rounded-xl bg-canvas px-4 py-3.5 text-sm leading-relaxed text-body">
          {time >= REASON_SHOW_AT && (
            <div className="animate-reveal">
              <strong className="text-ink">Why KL Cement failed:</strong> the supplier entered ₹900 GST instead of
              ₹9,000. Ask them to amend it in their next GSTR-1.
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${warn ? "bg-warn-bg" : "bg-canvas"}`}>
      <p className={`text-xs ${warn ? "text-warn" : "text-subtle"}`}>{label}</p>
      <p className={`heading tabular mt-1 text-lg font-semibold sm:text-xl ${warn ? "text-warn" : ""}`}>{value}</p>
    </div>
  );
}
