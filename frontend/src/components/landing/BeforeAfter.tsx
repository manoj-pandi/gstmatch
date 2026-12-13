"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import { useLoopingClock } from "@/hooks/useLoopingClock";

// "Before" is a messy hand-made Excel sheet. "After" is the GSTMatch result.
// On tablet and desktop the two sit on top of each other and you drag a
// handle to show more of one or the other. On phones they simply stack.

const SHEET_ROWS = [
  { invoice: "KLC/118/26", books: "9000", portal: "900", note: "?? check", flag: true },
  { invoice: "SBP/26/71", books: "7560", portal: "7560", note: "GSTIN??" },
  { invoice: "XT/509", books: "5000", portal: "", note: "missing?", flag: true },
  { invoice: "INV/2026/001", books: "18000", portal: "18000", note: "" },
  { invoice: "AH/77", books: "2340", portal: "", note: "call", flag: true },
  { invoice: "RT/882", books: "6480", portal: "6480", note: "oct?" },
  { invoice: "VE1203", books: "3330.4", portal: "3330", note: "", flag: true },
];

const RESULTS = [
  { text: "✓ 19 bills matched, including format and rounding gaps", className: "text-ok" },
  { text: "! KL Cement filed ₹900 instead of ₹9,000", className: "text-warn" },
  { text: "! Sri Balaji Paints filed from another GSTIN", className: "text-warn" },
  { text: "× 3 suppliers haven’t filed yet", className: "text-bad" },
  { text: "→ 5 supplier messages ready to send", className: "text-brand-hover" },
];

export function BeforeAfter() {
  const { ms } = useLoopingClock(60_000);
  const [dragging, setDragging] = useState(false);
  // null until someone drags; until then the handle sways gently by itself
  const [draggedTo, setDraggedTo] = useState<number | null>(null);

  const split = draggedTo ?? 50 + 20 * Math.sin(ms / 1500); // percent from the left

  // move the handle to where the pointer is, kept a little inside the box
  function moveHandle(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const percent = ((event.clientX - box.left) / box.width) * 100;
    setDraggedTo(Math.max(8, Math.min(92, percent)));
  }

  return (
    <section className="mx-auto max-w-300 px-4 pb-20 sm:px-6">
      <p className="text-sm font-semibold tracking-[0.08em] text-brand uppercase">Before and after</p>
      <h2 className="heading mt-2.5 text-[28px] font-bold sm:text-4xl">Same 7 bills. Two ways to check them.</h2>
      <p className="mt-2 hidden text-[17px] text-muted sm:block">Drag the handle to compare.</p>

      <div
        onPointerDown={(event) => {
          setDragging(true);
          moveHandle(event);
        }}
        onPointerMove={(event) => dragging && moveHandle(event)}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
        // the CSS variable is read by the sm: clip-path class below
        style={{ "--clip": `${100 - split}%` } as CSSProperties}
        className="relative mt-7 flex flex-col overflow-hidden rounded-[22px] border border-line bg-white sm:block sm:h-95 sm:cursor-ew-resize sm:touch-pan-y sm:select-none"
      >
        {/* AFTER: sits underneath, its content on the right half */}
        <div className="order-2 border-t border-line bg-[linear-gradient(160deg,#EEF2FF,#FFFFFF)] p-5 sm:absolute sm:inset-0 sm:border-0 sm:py-7 sm:pr-8 sm:pl-[52%]">
          <p className="text-xs font-bold text-brand-hover">AFTER · GSTMATCH</p>
          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-line bg-white p-3">
              <p className="text-xs text-subtle">Safe to claim</p>
              <p className="heading tabular mt-0.5 text-2xl font-bold">₹1,84,600</p>
            </div>
            <div className="rounded-xl bg-warn-bg p-3">
              <p className="text-xs text-warn">At risk</p>
              <p className="heading tabular mt-0.5 text-2xl font-bold text-warn">₹24,800</p>
            </div>
          </div>
          <ul className="mt-4 grid gap-2 text-[15px]">
            {RESULTS.map((result) => (
              <li key={result.text} className={result.className}>
                {result.text}
              </li>
            ))}
          </ul>
        </div>

        {/* BEFORE: sits on top and is cut off at the handle (only from sm: up) */}
        <div className="bg-white p-5 sm:absolute sm:inset-0 sm:px-8 sm:py-7 sm:[clip-path:inset(0_var(--clip)_0_0)]">
          <p className="text-xs font-bold text-bad">BEFORE · EXCEL BY HAND</p>
          <div className="mt-3.5 grid w-full grid-cols-[1.3fr_1fr_1fr_1fr] border-t border-l border-line sm:w-[44%] sm:min-w-100">
            {["Invoice", "Books GST", "2B GST", "Note"].map((title) => (
              <div key={title} className="truncate border-r border-b border-line bg-[#F2F4F7] px-2.5 py-2 text-xs font-bold">
                {title}
              </div>
            ))}
            {SHEET_ROWS.map((row) => (
              <SheetRow key={row.invoice} {...row} />
            ))}
          </div>
          <p className="mt-3.5 text-sm text-subtle">Row by row, with VLOOKUP and guesswork.</p>
        </div>

        {/* the handle */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 -ml-[1.5px] hidden w-0.75 bg-brand sm:block"
          style={{ left: `${split}%` }}
        >
          <span className="absolute top-1/2 left-1/2 flex size-10.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-brand text-[15px] font-bold text-white shadow-[0_6px_16px_-4px_rgba(79,70,229,0.6)]">
            ⇆
          </span>
        </div>
      </div>
    </section>
  );
}

type SheetRowProps = { invoice: string; books: string; portal: string; note: string; flag?: boolean };

function SheetRow({ invoice, books, portal, note, flag }: SheetRowProps) {
  const cell = "truncate border-r border-b border-line px-2.5 py-2 text-xs";
  return (
    <>
      <div className={`${cell} font-mono`}>{invoice}</div>
      <div className={`${cell} font-mono`}>{books}</div>
      {/* cells someone highlighted yellow while checking by hand */}
      <div className={`${cell} font-mono ${flag ? "bg-[#FEF9C3]" : ""}`}>{portal}</div>
      <div className={`${cell} text-bad italic`}>{note}</div>
    </>
  );
}
