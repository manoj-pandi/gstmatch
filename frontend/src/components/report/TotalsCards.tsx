"use client";

import type { ReactNode } from "react";
import { useCountUp } from "@/hooks/useCountUp";
import { formatINR } from "@/lib/format";
import type { MatchTotals } from "@/lib/matching";
import type { ReportNumbers } from "@/lib/reports";

// The four cards at the top of the Report. The numbers count up when the page
// opens (straight to the end with reduced motion).

type Props = { totals: MatchTotals; numbers: ReportNumbers; onMessages: () => void };

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const TotalsCards = ({ totals, numbers, onMessages }: Props) => {
  const progress = useCountUp(1200);
  const safe = totals.safeToClaim;
  const risk = numbers.atRiskNow;
  const share = safe + risk > 0 ? (safe / (safe + risk)) * 100 : 100;
  const { matched, mismatch, missing_in_2b: missing } = totals.counts;

  return (
    <section aria-label="Totals" className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
      <Card label="Safe to claim" value={formatINR(safe * progress)} delay={0}>
        <div aria-hidden="true" className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-[#F2F4F7]">
          <div className="animate-grow-x origin-left bg-ok-dot" style={{ width: `${share}%`, animationDelay: "0.2s" }} />
          <div className="animate-grow-x origin-left bg-warn-dot" style={{ width: `${100 - share}%`, animationDelay: "0.5s" }} />
        </div>
      </Card>

      <div className="animate-fade-up rounded-[14px] border border-warn-line bg-warn-bg p-3 transition-transform duration-200 hover:-translate-y-0.5 sm:p-4" style={{ animationDelay: "0.05s" }}>
        <p className="text-[13px] text-warn">Credit at risk</p>
        <p className="heading tabular mt-1.5 text-xl font-semibold text-warn sm:text-2xl">{formatINR(risk * progress)}</p>
        {numbers.suppliersToMessage > 0 ? (
          <button type="button" onClick={onMessages} className="mt-1.5 cursor-pointer text-left text-xs font-semibold text-warn underline decoration-warn/40 underline-offset-2 hover:decoration-warn">
            {plural(numbers.suppliersToMessage, "supplier")} to message →
          </button>
        ) : (
          <p className="mt-1.5 text-xs text-warn">Nothing to chase</p>
        )}
        {numbers.resolvedAmount > 0 && <p className="mt-1 text-xs text-ok">{formatINR(numbers.resolvedAmount)} turned up in a later GSTR-2B</p>}
      </div>

      <Card label="Bills in your books" value={String(Math.round(numbers.billsInBooks * progress))} delay={0.1}>
        <p className="mt-1.5 text-xs text-subtle">
          {numbers.aiBills} read by AI · {numbers.excelBills} from Excel
        </p>
      </Card>

      <Card
        label="Bills matched"
        value={
          <>
            {Math.round(matched * progress)} <span className="text-[15px] text-faint">of {numbers.billsInBooks}</span>
          </>
        }
        delay={0.15}
      >
        <p className="mt-1.5 text-xs text-subtle">
          {mismatch} mismatch · {missing} missing
        </p>
      </Card>
    </section>
  );
};

const Card = ({ label, value, delay, children }: { label: string; value: ReactNode; delay: number; children?: ReactNode }) => (
  <div
    className="animate-fade-up rounded-[14px] border border-line bg-white p-3 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-16px_rgba(11,18,32,0.25)] sm:p-4"
    style={{ animationDelay: `${delay}s` }}
  >
    <p className="text-[13px] text-subtle">{label}</p>
    <p className="heading tabular mt-1.5 text-xl font-semibold sm:text-2xl">{value}</p>
    {children}
  </div>
);
