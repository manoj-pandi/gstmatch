import Link from "next/link";
import { cn } from "@/lib/cn";

// "Ready to match": the counts so far, what's still missing, and the button
// that starts matching (Module 4). Matching runs in the background.

type Props = {
  invoices: number;
  aiBills: number | null; // null = not offered yet
  rows: number;
  warnings: number;
  uploadingCount: number;
  missing: string[]; // what's left before matching can start
  ready: boolean;
  // real months: starts matching. The sample page leaves it out and links instead.
  onStart?: () => void;
  starting?: boolean;
  startError?: string | null;
  // the sample page: "Start matching" is a plain link to the sample processing page
  startHref?: string;
  // matching is already going: link to its progress instead
  runningHref?: string;
  // a finished match exists and still fits the files
  matchedAgain?: boolean;
  // AI-read bills waiting on the Review page (Module 6)
  reviewHref?: string;
  reviewCount?: number;
};

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const startStyles =
  "mt-5 flex w-full animate-ready items-center justify-center gap-2 rounded-xl bg-brand p-3.25 text-[15px] font-semibold text-white transition hover:brightness-90 active:scale-[0.98] disabled:animate-none disabled:cursor-wait disabled:opacity-80";

export const ReadyCard = ({
  invoices,
  aiBills,
  rows,
  warnings,
  uploadingCount,
  missing,
  ready,
  onStart,
  starting = false,
  startError,
  startHref,
  runningHref,
  matchedAgain = false,
  reviewHref,
  reviewCount = 0,
}: Props) => (
  <div className="animate-fade-up rounded-2xl border border-line bg-white p-5" style={{ animationDelay: "0.12s" }}>
    <h2 className="heading text-lg font-semibold">Ready to match</h2>
    <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2.5 text-sm">
      <dt className="text-subtle">GSTR-2B invoices</dt>
      <dd className="tabular font-semibold">{invoices.toLocaleString("en-IN")}</dd>
      <dt className="text-subtle">Bills to read with AI</dt>
      <dd className={cn("tabular font-semibold", aiBills === null && "font-normal text-subtle")}>
        {aiBills === null ? "Later update" : aiBills}
      </dd>
      <dt className="text-subtle">Rows from Excel</dt>
      <dd className="tabular font-semibold">{rows.toLocaleString("en-IN")}</dd>
      {warnings > 0 && (
        <>
          <dt className="text-subtle">Rows with a warning</dt>
          <dd className="tabular font-semibold text-warn">{warnings.toLocaleString("en-IN")}</dd>
        </>
      )}
      <dt className="text-subtle">Estimated time</dt>
      <dd className="font-semibold">Under a minute</dd>
    </dl>

    {runningHref ? (
      <Link href={runningHref} className={cn(startStyles, "animate-none")}>
        <span className="size-3.5 animate-spin-fast rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
        Matching is running · See progress
      </Link>
    ) : uploadingCount > 0 ? (
      <div role="status" className="mt-5 flex items-center justify-center gap-2.5 rounded-xl bg-brand-tint p-3.25 text-[15px] font-semibold text-brand-hover">
        <span className="size-3.5 animate-spin-fast rounded-full border-2 border-brand-soft border-t-brand" aria-hidden="true" />
        Uploading {uploadingCount} file{uploadingCount === 1 ? "" : "s"}…
      </div>
    ) : ready && startHref ? (
      <Link href={startHref} className={startStyles}>
        Start matching
        <Arrow />
      </Link>
    ) : ready && onStart ? (
      <>
        <button type="button" onClick={onStart} disabled={starting} className={startStyles}>
          {starting ? (
            <>
              <span className="size-3.5 animate-spin-fast rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
              Starting…
            </>
          ) : (
            <>
              {matchedAgain ? "Match again" : "Start matching"}
              <Arrow />
            </>
          )}
        </button>
        {startError && (
          <p role="alert" className="mt-2 text-center text-[13px] font-semibold text-bad">
            {startError}
          </p>
        )}
      </>
    ) : (
      <>
      {reviewHref && reviewCount > 0 && (
        <Link href={reviewHref} className={cn(startStyles, "animate-none")}>
          Review {reviewCount} bill{reviewCount === 1 ? "" : "s"}
          <Arrow />
        </Link>
      )}
      <ul className={cn("flex flex-col gap-2 rounded-xl bg-canvas p-3.5 text-sm text-muted", reviewHref && reviewCount > 0 ? "mt-3" : "mt-5")}>
        {missing.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <span aria-hidden="true" className="mt-1.5 size-1.5 flex-none rounded-full bg-faint" />
            {item}
          </li>
        ))}
      </ul>
      </>
    )}
    <p className="mt-3 text-[13px] leading-normal text-subtle">It runs in the background. You can close this page and come back later.</p>
  </div>
);
