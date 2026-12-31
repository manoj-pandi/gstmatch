"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { FormError } from "@/components/auth/FormError";
import { DemoBadge } from "@/components/upload/PurchaseCard";
import { BILL_FIELDS, type BillField, type Confidence, fieldsInCheckOrder, toInput, type ReviewView as ReviewData } from "@/lib/bills";
import { cn } from "@/lib/cn";
import { BillViewer } from "./BillViewer";
import type { ShownBill } from "./sampleReview";

// Review AI-read bills (GSTMatch-design/Review.dc.html): the bill on the left,
// what the AI read on the right, Low fields first. "Confirm and next" (or
// Enter) saves the values; every change goes in the audit log.

export type Typed = Record<BillField, string>;

type Props = {
  view: ReviewData & { bills: ShownBill[] };
  isSample?: boolean;
  filesHref: string;
  onConfirm: (bill: ShownBill, typed: Typed) => Promise<void>;
  onReject: (bill: ShownBill) => Promise<void>;
};

const PILL: Record<Confidence, { label: string; className: string }> = {
  low: { label: "Low", className: "bg-warn-bg text-warn" },
  medium: { label: "Medium", className: "bg-[#FFFAEB] text-[#B54708]" },
  high: { label: "High", className: "bg-ok-bg text-ok" },
};

const toCheck = (bill: ShownBill) => bill.status === "review" || bill.status === "unreadable";

const initialTyped = (bill: ShownBill) => Object.fromEntries(BILL_FIELDS.map((field) => [field.key, toInput(field.key, bill.fields?.[field.key]?.value ?? null)])) as Typed;

const supplierOf = (bill: ShownBill) => bill.fields?.supplierName.value ?? bill.name;

const issueOf = (bill: ShownBill) => {
  if (bill.status === "reading") return "Reading with AI…";
  if (bill.status === "unreadable") return "Couldn’t read · type it in";
  if (bill.status === "saved") return bill.confirmed ? "Checked" : "Checked automatically";
  const low = fieldsInCheckOrder(bill.fields).filter((field) => field.read?.confidence === "low");
  if (low.length === 1) return `${low[0].label} to check`;
  return `${low.length} values to check`;
};

const Spinner = () => <span className="size-3.5 flex-none animate-spin-fast rounded-full border-2 border-brand-soft border-t-brand" aria-hidden="true" />;

export const ReviewView = ({ view, isSample = false, filesHref, onConfirm, onReject }: Props) => {
  const { bills } = view;
  const firstToCheck = bills.find(toCheck) ?? bills[0];
  const [selectedId, setSelectedId] = useState<string | null>(firstToCheck?.id ?? null);
  const [drafts, setDrafts] = useState<Record<string, Typed>>({});
  const [busy, setBusy] = useState<"confirm" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askReject, setAskReject] = useState(false);
  // Start on "All checked" when nothing is left to check, so a reload (or the
  // page being rebuilt after the last confirm) doesn't fall back to a bill.
  const [allDone, setAllDone] = useState(() => bills.length > 0 && !bills.some((item) => toCheck(item) || item.status === "reading"));
  const [showBill, setShowBill] = useState(true);

  const bill = bills.find((item) => item.id === selectedId) ?? firstToCheck;
  const checked = bills.filter((item) => item.status === "saved").length;
  const pct = bills.length ? Math.round((checked / bills.length) * 100) : 0;

  const pick = (id: string) => {
    setSelectedId(id);
    setError(null);
    setAskReject(false);
    setAllDone(false);
  };

  if (!bill) {
    return (
      <>
        <Header view={view} isSample={isSample} checked={0} total={0} pct={0} />
        <div className="mt-6 max-w-xl rounded-2xl border border-line bg-white p-6">
          <h2 className="heading text-lg font-semibold">No bills to review in {view.period.monthLabel}</h2>
          <p className="mt-1.5 text-sm text-muted">Upload PDF or photo bills on the month’s files page, and the ones the AI isn’t sure about appear here.</p>
          <Link href={filesHref} className="mt-4 inline-block text-sm font-semibold text-brand hover:text-brand-hover">
            Go to the month’s files →
          </Link>
        </div>
      </>
    );
  }

  const initial = initialTyped(bill);
  const typed = drafts[bill.id] ?? initial;
  const changed = BILL_FIELDS.some((field) => typed[field.key].trim() !== initial[field.key].trim());
  const setField = (key: BillField, value: string) => setDrafts((all) => ({ ...all, [bill.id]: { ...(all[bill.id] ?? initial), [key]: value } }));

  const nextAfter = (id: string) => {
    const index = bills.findIndex((item) => item.id === id);
    const order = [...bills.slice(index + 1), ...bills.slice(0, index)];
    return order.find(toCheck) ?? null;
  };

  const confirm = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || bill.status === "reading") return;
    setBusy("confirm");
    setError(null);
    try {
      await onConfirm(bill, typed);
      setDrafts((all) => {
        const rest = { ...all };
        delete rest[bill.id];
        return rest;
      });
      const next = nextAfter(bill.id);
      if (next) pick(next.id);
      else setAllDone(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save this bill. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const reject = async () => {
    setBusy("reject");
    setError(null);
    try {
      const next = nextAfter(bill.id);
      await onReject(bill);
      setAskReject(false);
      if (next) pick(next.id);
      else setAllDone(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t remove this bill. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const ordered = fieldsInCheckOrder(bill.fields);
  const firstReason = ordered.find((field) => field.read && field.read.confidence !== "high")?.read?.reason ?? null;

  return (
    <>
      <Header view={view} isSample={isSample} checked={checked} total={bills.length} pct={pct} />

      <div className="@container mt-6">
        <div className="flex flex-wrap items-start gap-5">
          {/* the bills: a column only when there is still room for the bill (480px+) and the fields (380px) beside it; otherwise a row that scrolls */}
          <ul aria-label="Bills to review" className="flex w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] @min-[1160px]:w-60 @min-[1160px]:flex-col @min-[1160px]:overflow-visible @min-[1160px]:pb-0">
            {bills.map((item, index) => {
              const on = item.id === bill.id;
              const done = item.status === "saved";
              return (
                <li key={item.id} className="flex-[0_0_230px] @min-[1160px]:flex-none">
                  <button
                    type="button"
                    onClick={() => pick(item.id)}
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-left transition-colors hover:border-[#C9D0DA]",
                      on ? "border-brand bg-white" : "border-line bg-transparent",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex size-7 flex-none items-center justify-center rounded-lg text-xs font-bold",
                        done ? "bg-brand text-white" : item.status === "reading" ? "bg-brand-tint text-brand" : on ? "bg-warn-bg text-warn" : "bg-[#F2F4F7] text-body",
                      )}
                    >
                      {done ? "✓" : item.status === "reading" ? <Spinner /> : index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">{supplierOf(item)}</span>
                      <span className={cn("block truncate text-xs", toCheck(item) ? "text-warn" : "text-subtle")}>{issueOf(item)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* the bill and what the AI read: side by side when there's room,
              otherwise stacked with the bill foldable so the fields stay close */}
          <div className="@container/pane min-w-0 flex-[1_1_480px]">
          <div className="flex flex-col gap-5 @min-[880px]/pane:flex-row @min-[880px]/pane:items-start">
          <div className="min-w-0 @min-[880px]/pane:min-w-120 @min-[880px]/pane:flex-1">
            <button
              type="button"
              onClick={() => setShowBill((value) => !value)}
              aria-expanded={showBill}
              className="mb-2 flex w-full cursor-pointer items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-semibold text-body @min-[880px]/pane:hidden"
            >
              {showBill ? "Hide the bill" : "Show the bill"}
              <span aria-hidden="true" className={cn("transition-transform", showBill && "rotate-180")}>
                ⌄
              </span>
            </button>
            <div className={cn(!showBill && "@max-[880px]/pane:hidden")}>
              <BillViewer key={bill.id} bill={bill} isSample={isSample} />
            </div>
          </div>

          {/* what the AI read */}
          {allDone ? (
            <AllChecked bills={bills} filesHref={filesHref} />
          ) : (
            <form
              key={bill.id}
              onSubmit={(event) => void confirm(event)}
              aria-label="What the AI read"
              className="flex min-w-0 animate-swap flex-col gap-3.5 @min-[880px]/pane:w-95 @min-[880px]/pane:flex-none rounded-2xl border border-line bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="heading text-lg font-semibold">What the AI read</h2>
                {!isSample && <DemoBadge />}
              </div>

              {bill.status === "reading" ? (
                <p role="status" className="flex items-center gap-2.5 rounded-xl bg-brand-tint p-3.5 text-sm font-semibold text-brand-hover">
                  <Spinner />
                  The AI is still reading this bill…
                </p>
              ) : bill.status === "unreadable" ? (
                <Notice tone="bad">{bill.error ?? "The AI couldn’t read this bill."} Type the values in from the bill, or remove it.</Notice>
              ) : bill.status === "saved" ? (
                <Notice tone="ok">{bill.confirmed ? "Checked by you. You can still correct a value." : "Checked automatically: every value passed our checks. Confirm it, or correct a value."}</Notice>
              ) : firstReason ? (
                <Notice tone="warn">{firstReason}</Notice>
              ) : null}

              {ordered.map(({ key, label, kind, read }) => {
                const level = bill.status === "unreadable" ? null : (read?.confidence ?? null);
                const flagged = level === "low" || level === "medium";
                const id = `field-${key}`;
                return (
                  <div key={key} className="flex flex-col gap-1.5">
                    <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-body">
                      {label}
                      {level && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", PILL[level].className)}>{PILL[level].label}</span>}
                    </label>
                    <input
                      id={id}
                      type="text"
                      value={typed[key]}
                      onChange={(event) => setField(key, event.target.value)}
                      disabled={bill.status === "reading" || busy !== null}
                      inputMode={kind === "money" ? "decimal" : undefined}
                      placeholder={kind === "date" ? "DD/MM/YYYY" : kind === "money" ? "0.00" : undefined}
                      autoComplete="off"
                      spellCheck={false}
                      aria-describedby={flagged && read?.reason && read.reason !== firstReason ? `${id}-why` : undefined}
                      className={cn(
                        "tabular w-full rounded-[10px] px-3 py-2.5 text-[15px] transition outline-none focus:border-brand focus:ring-4 focus:ring-brand/15",
                        level === "low" ? "border-[1.5px] border-[#E7A653] bg-[#FFFCF5]" : level === "medium" ? "border border-[#FEC84B] bg-[#FFFDF5]" : "border border-line-input",
                        (kind === "gstin" || key === "invoiceNo") && "font-mono text-[14px]",
                      )}
                    />
                    {flagged && read?.reason && read.reason !== firstReason && (
                      <p id={`${id}-why`} className={cn("text-xs", level === "low" ? "text-warn" : "text-[#B54708]")}>
                        {read.reason}
                        {read.seen && read.seen !== read.value && key !== "invoiceNo" ? ` The bill shows “${read.seen}”.` : ""}
                      </p>
                    )}
                  </div>
                );
              })}

              {error && <FormError message={error} />}

              {askReject ? (
                <div role="alertdialog" aria-label="Remove this bill?" className="rounded-xl border border-bad-line bg-bad-bg p-3.5">
                  <p className="text-sm font-semibold text-bad">Remove this bill? It won’t be matched, and its file is deleted.</p>
                  <div className="mt-3 flex gap-2.5">
                    <button type="button" onClick={() => setAskReject(false)} className="flex-1 cursor-pointer rounded-[10px] border border-line-input bg-white p-2.5 text-sm font-semibold">
                      Keep it
                    </button>
                    <button
                      type="button"
                      onClick={() => void reject()}
                      disabled={busy !== null}
                      className="flex-1 cursor-pointer rounded-[10px] bg-bad p-2.5 text-sm font-semibold text-white transition hover:brightness-90 disabled:opacity-70"
                    >
                      {busy === "reject" ? "Removing…" : "Remove bill"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAskReject(true)}
                    disabled={busy !== null}
                    className="flex-1 cursor-pointer rounded-[10px] border border-line-input bg-white p-3 text-sm font-semibold text-ink transition hover:shadow-[inset_0_0_0_999px_rgba(11,18,32,0.05)] disabled:opacity-70"
                  >
                    Reject this bill
                  </button>
                  <button
                    type="submit"
                    disabled={busy !== null || bill.status === "reading"}
                    className="flex-1 cursor-pointer rounded-[10px] bg-brand p-3 text-sm font-semibold text-white transition hover:brightness-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {busy === "confirm" ? "Saving…" : bill.status === "saved" && bill.confirmed ? "Save changes" : "Confirm and next"}
                  </button>
                </div>
              )}
              <p className="text-xs text-subtle" aria-live="polite">
                {changed ? "Your correction is saved in the audit log." : "Check each value against the bill. Press Enter to confirm."}
              </p>
            </form>
          )}
          </div>
          </div>
        </div>
      </div>
    </>
  );
};

const Header = ({ view, isSample, checked, total, pct }: { view: ReviewData; isSample: boolean; checked: number; total: number; pct: number }) => (
  <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-subtle">
        {view.period.client.name} · {view.period.monthLabel}
        {isSample ? <span className="font-semibold text-warn">· Sample data</span> : <DemoBadge className="ml-1" />}
      </p>
      <h1 className="heading mt-1.5 text-2xl font-bold sm:text-[30px]">Review AI-read bills</h1>
    </div>
    {total > 0 && (
      <div className="flex w-full items-center gap-3 sm:w-auto">
        <span className="tabular flex-none text-sm font-semibold text-body">
          {checked} of {total} checked
        </span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E4E7EC] sm:w-40 sm:flex-none" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Bills checked">
          <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
    )}
  </div>
);

const Notice = ({ tone, children }: { tone: "warn" | "bad" | "ok"; children: React.ReactNode }) => (
  <div
    className={cn(
      "flex items-start gap-2.5 rounded-xl border p-3 text-sm",
      tone === "warn" && "border-warn-line bg-warn-bg text-warn",
      tone === "bad" && "border-bad-line bg-bad-bg text-bad",
      tone === "ok" && "border-ok-line bg-ok-bg text-ok",
    )}
  >
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className="mt-px flex-none">
      {tone === "ok" ? <path d="M5 12l5 5 9-10" /> : <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></>}
    </svg>
    <span>{children}</span>
  </div>
);

// Confirmed bills lose their file at once; a bill checked automatically keeps
// it (up to 24 hours) so it can still be looked at, so say which is which.
const filesNote = (bills: ShownBill[]) => {
  const autoKept = bills.some((bill) => bill.autoChecked && !bill.confirmed && bill.hasFile);
  if (!autoKept) return bills.length === 1 ? "Its file is deleted." : "Their files are deleted.";
  return "Files of bills you confirmed are deleted. Bills checked automatically keep their file for up to 24 hours so you can look at them, then it’s deleted.";
};

const AllChecked = ({ bills, filesHref }: { bills: ShownBill[]; filesHref: string }) => {
  const count = bills.length;
  return (
  <section aria-live="polite" className="flex min-w-0 animate-swap @min-[880px]/pane:w-95 @min-[880px]/pane:flex-none flex-col items-start gap-3 rounded-2xl border border-line bg-white p-5">
    <span className="inline-flex size-11 animate-pop items-center justify-center rounded-full bg-ok-bg text-ok" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
        <path d="M5 12l5 5 9-10" />
      </svg>
    </span>
    <h2 className="heading text-lg font-semibold">All checked ✓</h2>
    <p className="text-sm text-muted">
      {count === 1 ? "The bill is" : `All ${count} bills are`} checked and saved like Excel rows. {filesNote(bills)} Start matching from the month’s files page.
    </p>
    <Link href={filesHref} className="mt-1 inline-flex items-center gap-2 rounded-[10px] bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-90">
      Back to the month’s files →
    </Link>
  </section>
  );
};
