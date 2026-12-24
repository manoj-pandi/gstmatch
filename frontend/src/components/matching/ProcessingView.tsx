import Link from "next/link";
import type { ReactNode } from "react";
import { buttonStyles } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import type { StepState } from "@/lib/matching";

// The Processing page's look (GSTMatch-design/Processing.dc.html), shared by the
// real page and the sample replay. It only draws what it's given.

export type ShownStep = { key: string; title: string; detail: string; state: StepState };

export type DoneSummary = {
  atRisk: number; // rupees
  suppliersToContact: number;
  matched: number;
  billsCompared: number;
  reportHref: string;
  filesHref: string;
};

type Props = {
  clientName: string;
  clientHref: string;
  monthLabel: string;
  isSample?: boolean;
  steps: ShownStep[];
  pct: number;
  finished: boolean;
  activity: { time: string; message: string }[];
  done?: DoneSummary | null;
  // the report preview on the right once it's done
  preview?: ReactNode;
  onReplay?: () => void;
  notice?: string | null;
};

const inr = (amount: number) => `₹${Math.round(amount).toLocaleString("en-IN")}`;

export const ProcessingView = ({ clientName, clientHref, monthLabel, isSample, steps, pct, finished, activity, done, preview, onReplay, notice }: Props) => {
  const counted = steps.filter((step) => step.state !== "skipped");
  const activeIndex = counted.findIndex((step) => step.state === "active");
  const active = counted[activeIndex];
  return (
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
        <h1 className="heading text-2xl font-bold [overflow-wrap:anywhere] sm:text-[30px]">
          {finished ? "Matching complete" : "Matching in progress"}
          {isSample && (
            <span className="ml-2.5 inline-block rounded-full border border-warn-line bg-warn-bg px-2.5 py-0.5 align-middle font-sans text-xs font-semibold tracking-normal text-warn">
              Sample data
            </span>
          )}
        </h1>
        {onReplay && (
          <button type="button" onClick={onReplay} className={buttonStyles("secondary", "md", "px-3.5 py-2.25 text-[13px]")}>
            Replay demo
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[2_1_520px] animate-fade-up rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] text-subtle" aria-live="polite">
              {finished ? `All ${counted.length} steps finished` : active ? `Step ${activeIndex + 1} of ${counted.length} · ${active.title}` : "Waiting to start…"}
            </p>
            <p className="heading tabular text-[28px] font-bold">{pct}%</p>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Overall progress"
            className="mt-3.5 h-3 overflow-hidden rounded-full bg-[#EEF0F3]"
          >
            <div
              className={cn(
                "h-full rounded-full bg-brand transition-[width] duration-500 ease-out",
                !finished &&
                  "animate-stripes bg-[length:20px_20px] bg-[linear-gradient(45deg,rgba(255,255,255,.18)_25%,transparent_25%,transparent_50%,rgba(255,255,255,.18)_50%,rgba(255,255,255,.18)_75%,transparent_75%)]",
              )}
              style={{ width: `${pct}%` }}
            />
          </div>

          <ol className="mt-7 flex flex-col gap-1">
            {steps.map((step, index) => (
              <StepRow key={step.key} step={step} number={index + 1} />
            ))}
          </ol>

          {notice && (
            <p role="status" className="mt-4 rounded-xl bg-canvas px-3.5 py-2.5 text-sm text-subtle">
              {notice}
            </p>
          )}

          {finished && done && (
            <div className="mt-5 flex animate-fade-up flex-wrap items-center justify-between gap-4 rounded-[14px] border border-brand-soft bg-[#F5F7FF] p-4.5">
              <div className="min-w-0">
                <p className="text-base font-semibold">
                  {done.atRisk > 0 ? `Done. ${inr(done.atRisk)} of credit needs attention.` : "Done. Every bill lines up with GSTR-2B."}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {done.matched} of {done.billsCompared} bills matched
                  {done.suppliersToContact > 0 && ` · ${done.suppliersToContact} supplier${done.suppliersToContact === 1 ? "" : "s"} to contact`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 max-sm:w-full">
                <Link href={done.filesHref} className={buttonStyles("secondary", "md", "border-brand-soft text-sm max-sm:flex-1")}>
                  Back to files
                </Link>
                <Link href={done.reportHref} className={buttonStyles("primary", "md", "text-sm max-sm:flex-1")}>
                  Open report
                </Link>
              </div>
            </div>
          )}
        </section>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <div className="animate-fade-up rounded-2xl bg-ink p-4.5 text-[#D1D5DB]" style={{ animationDelay: "0.08s" }}>
            <p className="flex items-center gap-2 text-[13px] font-semibold text-white">
              <span className={cn("size-2 rounded-full bg-[#32D583]", !finished && "animate-pulse-dot")} aria-hidden="true" />
              Live activity
            </p>
            <ul className="mt-3 flex flex-col gap-2 font-mono text-[13px] leading-normal" aria-live="polite">
              {activity.length === 0 && <li className="text-[#6B7280]">Waiting for the first step…</li>}
              {activity.map((line, index) => (
                <li key={`${line.time}-${line.message}-${index}`} className="animate-fade-up [overflow-wrap:anywhere]">
                  <span className="text-[#6B7280]">{line.time}</span> {line.message}
                </li>
              ))}
            </ul>
          </div>
          <div className="animate-fade-up rounded-2xl border border-line bg-white p-4.5" style={{ animationDelay: "0.14s" }}>
            <p className="mb-3.5 text-sm font-semibold">Report preview</p>
            {finished && preview ? (
              preview
            ) : (
              <div className="flex flex-col gap-3" aria-hidden="true">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center gap-2.5">
                    <Skeleton className="h-5 w-[70px] rounded-full" />
                    <Skeleton className="h-3 flex-1" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
};

const StepRow = ({ step, number }: { step: ShownStep; number: number }) => {
  const { state } = step;
  return (
    <li
      className={cn(
        "flex items-center gap-3.5 rounded-xl p-3 transition-colors duration-300",
        state === "active" && "bg-[#F5F7FF]",
        state === "failed" && "bg-bad-bg",
      )}
      aria-current={state === "active" ? "step" : undefined}
    >
      <span
        className={cn(
          "inline-flex size-8 flex-none items-center justify-center rounded-full",
          state === "done" && "bg-brand text-white",
          state === "active" && "bg-brand-tint text-brand-hover",
          state === "failed" && "bg-[#FEE4E2] text-bad",
          (state === "waiting" || state === "skipped") && "bg-[#F2F4F7] text-subtle",
        )}
      >
        {state === "done" ? (
          <svg className="animate-burst" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
            <path d="M5 12l5 5 9-10" />
          </svg>
        ) : state === "active" ? (
          <svg className="animate-spin-fast" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
            <path d="M12 3a9 9 0 109 9" strokeLinecap="round" />
          </svg>
        ) : state === "failed" ? (
          <span className="text-[15px] font-extrabold" aria-hidden="true">
            !
          </span>
        ) : state === "skipped" ? (
          <span className="text-[15px] font-bold" aria-hidden="true">
            –
          </span>
        ) : (
          <span className="text-[13px] font-bold">{number}</span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("flex flex-wrap items-center gap-2 text-[15px] font-semibold", state === "waiting" || state === "skipped" ? "text-subtle" : "text-ink")}>
          {step.title}
          {state === "skipped" && (
            <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-semibold text-subtle">Later update</span>
          )}
          <span className="sr-only">
            {state === "done" ? "(done)" : state === "active" ? "(in progress)" : state === "failed" ? "(stopped here)" : state === "skipped" ? "(skipped)" : "(waiting)"}
          </span>
        </p>
        <p className="tabular mt-0.5 text-[13px] text-subtle">{step.detail}</p>
      </div>
    </li>
  );
};
