"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { extensionOf } from "@/lib/periods";

// The pieces of the Upload page (GSTMatch-design-module-3/Upload.dc.html)
// shared by the real page and the sample one.

// ---------- page frame ----------

type FrameProps = {
  clientName: string;
  clientHref: string;
  monthLabel: string;
  isSample?: boolean;
  main: ReactNode; // GSTR-2B and purchase cards
  aside: ReactNode; // "Ready to match" and the tip
};

export const UploadFrame = ({ clientName, clientHref, monthLabel, isSample, main, aside }: FrameProps) => (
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
    <h1 className="heading mt-2 text-2xl font-bold [overflow-wrap:anywhere] sm:text-[30px]">
      Upload this month’s files
      {isSample && (
        <span className="ml-2.5 inline-block rounded-full border border-warn-line bg-warn-bg px-2.5 py-0.5 align-middle font-sans text-xs font-semibold tracking-normal text-warn">
          Sample data
        </span>
      )}
    </h1>
    <Stepper />
    <div className="mt-6 flex flex-wrap items-start gap-5">
      <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-5">{main}</div>
      <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">{aside}</aside>
    </div>
  </>
);

// Upload is step 1; the later steps arrive in Modules 4–6.
const STEPS = ["Upload", "AI reading", "Review", "Report"];

export const Stepper = () => (
  <ol aria-label="Steps" className="mt-6 flex flex-wrap items-center gap-2.5 text-xs font-semibold sm:gap-2 sm:text-sm">
    {STEPS.map((step, index) => (
      <li key={step} className="contents">
        {index > 0 && <span aria-hidden="true" className="hidden h-0.5 w-3.5 bg-line-input sm:block lg:w-10" />}
        <span
          className={cn("flex items-center gap-2", index === 0 ? "text-brand-hover" : "text-subtle")}
          aria-current={index === 0 ? "step" : undefined}
        >
          <span
            className={cn(
              "inline-flex size-6.5 items-center justify-center rounded-full text-[13px]",
              index === 0 ? "bg-brand text-white" : "border-2 border-line-input",
            )}
          >
            {index + 1}
          </span>
          {step}
        </span>
      </li>
    ))}
  </ol>
);

export const Card = ({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) => (
  <section
    className={cn("animate-fade-up rounded-2xl border border-line bg-white p-5", className)}
    style={{ animationDelay: `${delay}s` }}
  >
    {children}
  </section>
);

export const TipCard = () => (
  <div
    className="animate-fade-up rounded-2xl border border-brand-soft bg-brand-tint p-5 text-[#3730A3]"
    style={{ animationDelay: "0.16s" }}
  >
    <p className="text-sm font-semibold text-[#312E81]">Tip</p>
    <p className="mt-1.5 text-sm leading-relaxed">
      Export the purchase register straight from Tally or your accounting software. The first time, you check which
      column is which; next month we remember it.
    </p>
  </div>
);

// ---------- files ----------

const TAG_COLOURS: Record<string, string> = {
  PDF: "bg-bad-bg text-bad",
  HEIC: "bg-bad-bg text-bad",
  JPG: "bg-info-bg text-info",
  JPEG: "bg-info-bg text-info",
  PNG: "bg-info-bg text-info",
  WEBP: "bg-info-bg text-info",
  XLSX: "bg-ok-bg text-ok",
  CSV: "bg-ok-bg text-ok",
  JSON: "bg-brand-tint text-brand-hover",
};

export const FileTag = ({ name }: { name: string }) => {
  const tag = extensionOf(name) || "FILE";
  return (
    <span
      className={cn(
        "min-w-8 flex-none rounded-md px-1.5 py-1.5 text-center text-[11px] font-bold",
        TAG_COLOURS[tag] ?? "bg-canvas text-subtle",
      )}
    >
      {tag.slice(0, 4)}
    </span>
  );
};

export const CheckIcon = ({ size = 14, className }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true" className={className}>
    <path d="M5 12l5 5 9-10" />
  </svg>
);

type FileRowProps = {
  name: string;
  // right of the name: "42%", "✓ 18 rows", a button...
  status?: ReactNode;
  // under the name: a line of detail, or the error
  detail?: ReactNode;
  error?: string;
  progress?: number | null; // 0..1 while uploading; 1 = done (green bar)
  onRemove?: () => void;
  removeLabel?: string;
  shake?: boolean;
};

export const FileRow = ({ name, status, detail, error, progress, onRemove, removeLabel = "Remove file", shake }: FileRowProps) => (
  <li
    className={cn(
      "flex animate-slide-in items-center gap-3 rounded-xl border px-3.5 py-3",
      error ? "border-[#F4C7C3] bg-[#FFFBFA]" : "border-[#EEF0F3] bg-white",
      error && shake && "animate-shake",
    )}
  >
    <FileTag name={name} />
    <div className="min-w-0 flex-1">
      <div className="flex justify-between gap-2 text-sm">
        <span className="truncate font-semibold" title={name}>
          {name}
        </span>
        {status}
      </div>
      {error ? (
        <p role="alert" className="mt-0.5 text-[13px] text-bad">
          {error}
        </p>
      ) : (
        detail
      )}
      {progress !== undefined && progress !== null && !error && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#EEF0F3]">
          <div
            className={cn("h-full transition-[width] duration-150 ease-linear", progress >= 1 ? "bg-ok-dot" : "bg-brand")}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
    </div>
    {onRemove && (
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${removeLabel}: ${name}`}
        className="inline-flex size-9 flex-none cursor-pointer items-center justify-center rounded-lg text-subtle hover:bg-black/5 hover:text-ink"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    )}
  </li>
);

// ---------- drop zone ----------

type DropZoneProps = {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  compact?: boolean;
  title: ReactNode;
  hint: string;
  label: string; // for screen readers: what the button does
  // sample mode: a click replays the demo instead of opening the file picker
  onPick?: () => void;
};

// A big button that opens the file picker, and also takes files dragged onto it.
export const DropZone = ({ accept, multiple, onFiles, disabled, compact, title, hint, label, onPick }: DropZoneProps) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [landed, setLanded] = useState(0);

  const take = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => (onPick ? onPick() : input.current?.click())}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          if (disabled) return;
          setLanded((n) => n + 1);
          take(event.dataTransfer.files);
        }}
        // replays the "landed" flash on every drop
        key={landed}
        className={cn(
          "group flex w-full cursor-pointer flex-col items-center gap-2.5 rounded-[14px] border-2 border-dashed text-center transition-[border-color,background-color,transform] duration-200",
          compact ? "px-4 py-5" : "px-4 py-6 sm:px-5 sm:py-9",
          over ? "scale-[1.01] border-brand bg-brand-tint" : "border-[#C9D0DA] bg-[#FBFCFD] hover:border-brand hover:bg-[#F5F7FF]",
          landed > 0 && "animate-drop-flash",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        <span className="inline-flex size-13 items-center justify-center rounded-[14px] bg-brand-tint transition-transform duration-250 ease-soft group-hover:-translate-y-1">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#4F46E5" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 16V4M6 10l6-6 6 6" />
            <path d="M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" />
          </svg>
        </span>
        <span className="text-base font-semibold">{title}</span>
        <span className="text-[13px] text-subtle">{hint}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(event) => {
          take(event.target.files);
          // picking the same file again should still upload it
          event.target.value = "";
        }}
      />
    </>
  );
};
