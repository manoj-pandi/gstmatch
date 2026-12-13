"use client";

import Link from "next/link";
import { useState } from "react";
import { useCountUp } from "@/hooks/useCountUp";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import { previewHref, type Preview } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { SAMPLE } from "@/lib/sample-data";

// The dashboard filled with the made-up sample business:
//   1. a banner saying this is sample data
//   2. the one number that matters: credit at risk
//   3. what to do next, and where this month's check has got to
// The numbers count up each time sample mode opens (useCountUp).

type SampleDashboardProps = {
  preview: Preview;
  onExit: () => void;
};

export function SampleDashboard({ preview, onExit }: SampleDashboardProps) {
  const isAccountant = preview.role === "accountant";

  return (
    <>
      <div
        role="status"
        className="mt-5 flex animate-fade-up flex-wrap items-center justify-between gap-3 rounded-xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn"
      >
        <span>
          <strong>Sample data.</strong>{" "}
          {isAccountant
            ? `${SAMPLE.clientName} is a made-up client for ${SAMPLE.month}. Nothing here is real.`
            : `This is a made-up business for ${SAMPLE.month}. Nothing here is real.`}
        </span>
        <button type="button" onClick={onExit} className="cursor-pointer font-semibold underline">
          Exit sample
        </button>
      </div>

      <AtRiskHero businessName={isAccountant ? SAMPLE.clientName : "Your business"} />

      <div className="mt-4 flex flex-wrap gap-4">
        <NextSteps preview={preview} />
        <MonthProgress />
      </div>
    </>
  );
}

/* ---------------- 2. the big indigo card ---------------- */

function AtRiskHero({ businessName }: { businessName: string }) {
  const progress = useCountUp(1200);
  const total = SAMPLE.safeToClaim + SAMPLE.atRisk;
  const safePercent = Math.round((SAMPLE.safeToClaim / total) * 100); // 88
  const riskPercent = 100 - safePercent; // 12

  const stats = [
    { value: Math.round(SAMPLE.billsChecked * progress), label: "bills checked" },
    { value: Math.round(SAMPLE.matched * progress), label: "matched" },
    { value: SAMPLE.billsToReview, label: "to review" },
    { value: SAMPLE.suppliersToContact, label: "suppliers" },
  ];

  return (
    <section className="relative mt-5.5 flex animate-fade-up flex-wrap items-center gap-5 overflow-hidden rounded-[18px] bg-[linear-gradient(135deg,#4F46E5,#6366F1_60%,#818CF8)] p-5 text-white sm:gap-7 sm:rounded-[22px] sm:p-7">
      {/* decorative circle in the corner */}
      <div aria-hidden="true" className="absolute -top-20 -right-20 size-70 rounded-full bg-white/12" />

      <div className="relative min-w-0 flex-[1_1_min(380px,100%)]">
        <p className="text-[15px] text-[#E0E7FF]">
          {businessName} · {SAMPLE.month} · credit that needs attention
        </p>
        <p className="heading tabular mt-1.5 text-[40px] leading-none font-bold sm:text-[56px]">
          {formatINR(SAMPLE.atRisk * progress)}
        </p>
        <p className="mt-2.5 text-[15px] text-[#E0E7FF]">
          across {SAMPLE.suppliersToContact} suppliers · {formatINR(SAMPLE.safeToClaim * progress)} is safe to claim
        </p>

        {/* safe vs at-risk bar */}
        <div className="mt-4.5 flex h-3 overflow-hidden rounded-full bg-white/20">
          <div className="origin-left animate-grow-x bg-white" style={{ width: `${safePercent}%` }} />
          <div className="origin-left animate-grow-x bg-amber-400 [animation-delay:0.3s]" style={{ width: `${riskPercent}%` }} />
        </div>
        <div className="mt-2 flex gap-4 text-[13px]">
          <span className="text-[#E0E7FF]">■ Safe {safePercent}%</span>
          <span className="text-amber-200">■ At risk {riskPercent}%</span>
        </div>
      </div>

      <div className="relative grid min-w-0 flex-[1_1_280px] grid-cols-2 gap-2.5">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className="animate-pop rounded-[14px] border border-white/22 bg-white/14 p-3.5"
            style={{ animationDelay: `${0.2 + index * 0.08}s` }}
          >
            <p className="heading tabular text-2xl font-bold">{stat.value}</p>
            <p className="mt-0.5 text-[13px] text-[#E0E7FF]">{stat.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------------- 3a. to-do list ---------------- */

type Todo = { id: string; title: string; detail: string; cta: string; href: string };

function getTodos(isAccountant: boolean): Todo[] {
  return [
    {
      id: "review",
      title: `Review ${SAMPLE.billsToReview} bills the AI wasn’t sure about`,
      detail: "KL Cement, Sakthi Pipes, Raja Tiles",
      cta: "Review",
      href: routes.review(SAMPLE_ID),
    },
    {
      id: "suppliers",
      title: `Message ${SAMPLE.suppliersToContact} suppliers`,
      detail: `${formatINR(SAMPLE.atRisk)} waits on their corrections`,
      cta: "Messages",
      href: routes.report(SAMPLE_ID),
    },
    isAccountant
      ? { id: "share", title: "Send the owner a view-only link", detail: "Or download the Excel for your files", cta: "Share", href: routes.report(SAMPLE_ID) }
      : { id: "share", title: "Download the report for your accountant", detail: "Excel or PDF", cta: "Download", href: routes.report(SAMPLE_ID) },
  ];
}

function NextSteps({ preview }: { preview: Preview }) {
  // ids of the to-dos that are ticked off (only kept while the page is open)
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const todos = getTodos(preview.role === "accountant");

  function toggle(id: string) {
    setDoneIds(doneIds.includes(id) ? doneIds.filter((doneId) => doneId !== id) : [...doneIds, id]);
  }

  return (
    <section className="min-w-0 flex-[2_1_520px] rounded-[18px] border border-line bg-white p-5.5">
      <div className="flex items-baseline justify-between">
        <h2 className="heading text-[19px] font-semibold">Do these next</h2>
        <span className="tabular text-[13px] text-subtle">
          {doneIds.length} of {todos.length} done
        </span>
      </div>

      <ol className="mt-4 flex flex-col gap-2.5">
        {todos.map((todo, index) => {
          const done = doneIds.includes(todo.id);
          return (
            <li
              key={todo.id}
              className={cn(
                "animate-slide-in rounded-[14px] border transition-colors duration-300",
                done ? "border-ok-line bg-[#F6FEF9]" : "border-line bg-white",
              )}
              style={{ animationDelay: `${0.15 + index * 0.1}s` }}
            >
              <div className="flex flex-wrap items-center gap-3.5 px-4 py-3.5 sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => toggle(todo.id)}
                  aria-pressed={done}
                  aria-label={`Mark “${todo.title}” as done`}
                  className={cn(
                    "inline-flex size-6.5 flex-none cursor-pointer items-center justify-center rounded-lg border-2 font-extrabold text-white transition-colors",
                    done ? "border-ok-dot bg-ok-dot" : "border-line-input bg-white",
                  )}
                >
                  {done && "✓"}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-[15px] font-semibold", done ? "text-[#667085] line-through" : "text-ink")}>
                    {todo.title}
                  </p>
                  <p className="mt-0.5 text-[13px] text-subtle">{todo.detail}</p>
                </div>
                <Link
                  href={previewHref(todo.href, preview)}
                  // on phones the button drops under the text, lined up with it
                  className="ml-10 rounded-[10px] bg-brand-tint px-3.5 py-2 text-[13px] font-semibold text-brand-hover transition hover:bg-[#E0E7FF] sm:ml-0"
                >
                  {todo.cta}
                </Link>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------------- 3b. timeline for this month ---------------- */

type StepState = "done" | "now" | "next";

const MONTH_STEPS: { mark: string; title: string; detail: string; state: StepState }[] = [
  { mark: "✓", title: "Files uploaded", detail: `GSTR-2B + ${SAMPLE.billsChecked} bills`, state: "done" },
  { mark: "✓", title: "AI read 6 bills", detail: "18 more came from Excel", state: "done" },
  { mark: "3", title: "Review", detail: `${SAMPLE.billsToReview} bills to check`, state: "now" },
  { mark: "4", title: "Report ready", detail: "After your review", state: "next" },
];

const DOT_STYLES: Record<StepState, string> = {
  done: "border-brand bg-brand text-white",
  now: "animate-ring border-brand bg-white text-brand",
  next: "border-line-input bg-white text-faint",
};

function MonthProgress() {
  return (
    <section className="min-w-0 flex-[1_1_280px] rounded-[18px] border border-line bg-white p-5.5">
      <h2 className="heading text-[19px] font-semibold">This month so far</h2>

      <ol className="relative mt-4.5">
        {/* the grey line behind the dots, and the indigo part that's done */}
        <span aria-hidden="true" className="absolute top-3.5 bottom-3.5 left-3.25 w-0.5 bg-line" />
        <span aria-hidden="true" className="absolute top-3.5 left-3.25 h-[52%] w-0.5 origin-top animate-grow-y bg-brand" />

        {MONTH_STEPS.map((step) => (
          <li key={step.title} className="relative flex gap-3.5 pb-5">
            <span
              className={cn(
                "relative inline-flex size-7 flex-none items-center justify-center rounded-full border-2 text-[13px] font-bold",
                DOT_STYLES[step.state],
              )}
            >
              {step.mark}
            </span>
            <span>
              <strong className={cn("block text-[15px]", step.state === "next" ? "text-faint" : "text-ink")}>
                {step.title}
              </strong>
              <span className="mt-0.5 block text-[13px] text-subtle">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
