"use client";

import { useState, useSyncExternalStore } from "react";
import { billFileUrl } from "@/lib/bills";
import { cn } from "@/lib/cn";
import type { ShownBill } from "./sampleReview";

// The bill itself, beside what the AI read. Photos zoom with − / +; a PDF
// uses the browser's own viewer (with its own zoom). The file is deleted once
// the bill is reviewed, so a checked bill may have nothing left to show.

const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2];

// Phone browsers (iOS Safari, Android Chrome) often can't show a PDF inside a
// page, so below 640px we offer to open it in a new tab instead.
const PHONE_QUERY = "(max-width: 639.98px)";
const subscribePhone = (onChange: () => void) => {
  const list = window.matchMedia(PHONE_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
};
const useIsPhone = () =>
  useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );

const PdfOnPhone = ({ name, url }: { name: string; url: string }) => (
  <div className="flex flex-col items-center gap-3 rounded-xl bg-white p-6 text-center">
    <span className="inline-flex size-11 items-center justify-center rounded-full bg-brand-tint text-brand" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </svg>
    </span>
    <p className="max-w-full truncate text-sm font-semibold text-ink" title={name}>
      {name}
    </p>
    <p className="text-[13px] text-subtle">PDF bills open best in their own tab on a phone.</p>
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-90"
    >
      Open the bill ↗
    </a>
  </div>
);

const ZoomButton = ({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: string }) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-line-input bg-white text-base font-semibold transition hover:shadow-[inset_0_0_0_999px_rgba(11,18,32,0.05)] disabled:cursor-not-allowed disabled:opacity-50"
  >
    {children}
  </button>
);

// the sample bill drawn as on paper (GSTMatch-design/Review.dc.html)
const SamplePaperBill = ({ bill }: { bill: ShownBill }) => {
  const paper = bill.paper;
  if (!paper) return null;
  return (
    <div className="animate-swap rounded-md bg-white p-5 text-[13px] text-body shadow-[0_12px_30px_-14px_rgba(11,18,32,0.35)] sm:-rotate-[0.6deg] sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-bold text-ink">{bill.fields?.supplierName.value}</p>
          <p className="mt-0.5 text-xs text-subtle">{paper.address}</p>
          <p className="tabular mt-0.5 text-xs">GSTIN: {bill.fields?.supplierGstin.value}</p>
        </div>
        <p className="text-sm font-bold tracking-wide text-ink">TAX INVOICE</p>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="animate-amber-ring rounded-md border-2 border-[#B45309] bg-warn-bg px-2 py-1">
          Invoice No: <strong className="tabular">{paper.invoiceSeen}</strong>
        </p>
        <p>
          Date: <strong className="tabular">{paper.date}</strong>
        </p>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_auto_auto] gap-x-5 gap-y-1.5 border-y border-line py-3">
        <span className="text-xs font-semibold text-subtle">Item</span>
        <span className="text-xs font-semibold text-subtle">Qty</span>
        <span className="text-right text-xs font-semibold text-subtle">Amount</span>
        <span>{paper.item}</span>
        <span className="tabular">{paper.qty}</span>
        <span className="tabular text-right">{paper.taxable}</span>
      </div>
      <div className="mt-3 ml-auto grid max-w-60 grid-cols-[1fr_auto] gap-y-1.5">
        <span>CGST 9%</span>
        <span className="tabular text-right">{paper.half}</span>
        <span>SGST 9%</span>
        <span className="tabular text-right">{paper.half}</span>
        <strong className="text-ink">Total</strong>
        <strong className="tabular text-right text-ink">{paper.total}</strong>
      </div>
    </div>
  );
};

export const BillViewer = ({ bill, isSample }: { bill: ShownBill; isSample: boolean }) => {
  const [zoomIndex, setZoomIndex] = useState(2);
  const [broken, setBroken] = useState(false);
  const zoom = ZOOMS[zoomIndex];
  const isPdf = bill.mimeType === "application/pdf";
  const canZoom = isSample || (bill.hasFile && !isPdf && !broken);
  const url = billFileUrl(bill.id);
  const isPhone = useIsPhone();

  return (
    <section aria-label="Bill" className="flex min-w-0 flex-col gap-3 rounded-2xl bg-[#E9ECF1] p-3 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[13px] font-semibold text-body" title={bill.name}>
          {bill.name}
        </span>
        {canZoom && (
          <span className="flex flex-none items-center gap-1.5">
            <ZoomButton label="Zoom out" onClick={() => setZoomIndex((i) => Math.max(0, i - 1))} disabled={zoomIndex === 0}>
              −
            </ZoomButton>
            <span className="tabular w-11 text-center text-xs font-semibold text-subtle" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <ZoomButton label="Zoom in" onClick={() => setZoomIndex((i) => Math.min(ZOOMS.length - 1, i + 1))} disabled={zoomIndex === ZOOMS.length - 1}>
              +
            </ZoomButton>
          </span>
        )}
      </div>

      {isSample ? (
        <div className="overflow-auto">
          <div style={{ zoom }} className="origin-top-left">
            <SamplePaperBill key={bill.id} bill={bill} />
          </div>
        </div>
      ) : !bill.hasFile ? (
        <div className="flex min-h-60 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-input bg-white/60 p-6 text-center">
          <p className="text-sm font-semibold text-body">The bill file has been deleted</p>
          <p className="max-w-80 text-[13px] text-subtle">Bill files are kept only until you review them, and deleted within 24 hours. The values below are saved.</p>
        </div>
      ) : isPdf && isPhone ? (
        <PdfOnPhone name={bill.name} url={url} />
      ) : isPdf ? (
        <object key={bill.id} data={`${url}#view=FitH&navpanes=0`} type="application/pdf" aria-label={`Bill ${bill.name}`} className="h-[70vh] max-h-[760px] min-h-[500px] w-full rounded-md bg-white">
          <div className="flex min-h-60 flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-sm text-body">This browser can’t show the PDF here.</p>
            <a href={url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand hover:text-brand-hover">
              Open the bill in a new tab →
            </a>
          </div>
        </object>
      ) : broken ? (
        <div className="flex min-h-60 items-center justify-center rounded-xl bg-white/60 p-6 text-center text-sm text-subtle">The bill couldn’t be shown. It may have just been deleted.</div>
      ) : (
        <div className="max-h-[75vh] overflow-auto rounded-md bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived file: no image optimisation or caching */}
          <img
            key={bill.id}
            src={url}
            alt={`Bill ${bill.name}`}
            onError={() => setBroken(true)}
            style={{ width: `${zoom * 100}%`, maxWidth: "none" }}
            className={cn("block h-auto", zoom <= 1 && "mx-auto")}
          />
        </div>
      )}
    </section>
  );
};
