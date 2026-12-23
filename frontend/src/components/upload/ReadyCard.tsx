import { cn } from "@/lib/cn";

// "Ready to match": the counts so far, and what's still missing. Matching
// itself is Module 4, so "Start matching" stays off for now.

type Props = {
  invoices: number;
  aiBills: number | null; // null = not offered yet
  rows: number;
  warnings: number;
  uploadingCount: number;
  missing: string[]; // what's left before matching can start
  ready: boolean;
  matchingAvailable?: boolean;
  startHref?: string;
};

export const ReadyCard = ({ invoices, aiBills, rows, warnings, uploadingCount, missing, ready, matchingAvailable = false, startHref }: Props) => (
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

    {uploadingCount > 0 ? (
      <div role="status" className="mt-5 flex items-center justify-center gap-2.5 rounded-xl bg-brand-tint p-3.25 text-[15px] font-semibold text-brand-hover">
        <span className="size-3.5 animate-spin-fast rounded-full border-2 border-brand-soft border-t-brand" aria-hidden="true" />
        Uploading {uploadingCount} file{uploadingCount === 1 ? "" : "s"}…
      </div>
    ) : ready && matchingAvailable && startHref ? (
      <a
        href={startHref}
        className="mt-5 flex animate-ready items-center justify-center gap-2 rounded-xl bg-brand p-3.25 text-[15px] font-semibold text-white transition hover:brightness-90 active:scale-[0.98]"
      >
        Start matching
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </a>
    ) : ready ? (
      <>
        <button
          type="button"
          disabled
          aria-describedby="matching-soon"
          className="mt-5 flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-[#A5B4FC] p-3.25 text-[15px] font-semibold text-white"
        >
          Start matching
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
        <p id="matching-soon" className="mt-2 text-center text-[13px] font-semibold text-brand-hover">
          Matching arrives in the next update
        </p>
      </>
    ) : (
      <ul className="mt-5 flex flex-col gap-2 rounded-xl bg-canvas p-3.5 text-sm text-muted">
        {missing.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <span aria-hidden="true" className="mt-1.5 size-1.5 flex-none rounded-full bg-faint" />
            {item}
          </li>
        ))}
      </ul>
    )}
    <p className="mt-3 text-[13px] leading-normal text-subtle">
      It runs in the background. You can close this page and we’ll notify you when it’s done.
    </p>
  </div>
);
