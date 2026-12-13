import type { CSSProperties } from "react";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/cn";

// The four small pictures shown beside "How it works".
// Most of the motion is plain CSS animation with a delay, so each scene plays
// from the start whenever it is mounted. `stepMs` is how far into the step we are.
export type SceneProps = { stepMs: number };

// A CSS animation delay, written as a style object.
function delay(seconds: number): CSSProperties {
  return { animationDelay: `${seconds}s` };
}

/* ---------------- Step 1: files fly into the drop zone ---------------- */

const UPLOAD_FILES = [
  { tag: "JSON", name: "GSTR2B_Nov.json", tagClass: "bg-brand-tint text-brand-hover", from: [-80, -60, -8] },
  { tag: "PDF", name: "KL_Cement.pdf", tagClass: "bg-bad-bg text-bad", from: [80, -70, 6] },
  { tag: "JPG", name: "bill_photo.jpg", tagClass: "bg-warn-bg text-warn", from: [-90, 70, 7] },
  { tag: "XLSX", name: "Register.xlsx", tagClass: "bg-ok-bg text-ok", from: [90, 60, -6] },
];

export function UploadScene() {
  return (
    <div className="mt-4 flex flex-1 flex-col justify-center gap-3">
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border-2 border-dashed border-[#A5B4FC] bg-white/60 p-4.5 sm:grid-cols-2">
        {UPLOAD_FILES.map((file, i) => {
          const [dx, dy, rotate] = file.from;
          // the fly-in keyframes read where to start from these CSS variables
          const flyFrom = { "--dx": `${dx}px`, "--dy": `${dy}px`, "--r": `${rotate}deg` } as CSSProperties;
          return (
            <div
              key={file.name}
              className="flex animate-fly-in items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2.5 shadow-[0_8px_20px_-14px_rgba(17,24,39,0.4)]"
              style={{ ...flyFrom, ...delay(0.1 + i * 0.25) }}
            >
              <span className={cn("tabular inline-flex size-9.5 flex-none items-center justify-center rounded-[9px] text-[11px] font-bold", file.tagClass)}>
                {file.tag}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{file.name}</span>
              <CheckDot style={delay(0.7 + i * 0.25)} />
            </div>
          );
        })}
      </div>
      <p className="animate-pop text-center text-[15px] font-semibold" style={delay(1.6)}>
        GSTR-2B + 24 bills ready
      </p>
    </div>
  );
}

/* ---------------- Step 2: the AI reads a bill ---------------- */

const READ_FIELDS = [
  { label: "GSTIN", value: "33AAECK4521D1Z7" },
  { label: "Invoice no.", value: "KLC/118/26" },
  { label: "Date", value: "08-11-2026" },
  { label: "GST", value: "₹9,000", highlight: true },
];
const FAKE_TEXT_LINES = [80, 60, 90, 45, 70, 85, 55, 75, 40, 65]; // widths in %

export function ReadScene() {
  return (
    <div className="mt-4 flex flex-1 flex-wrap items-center gap-4.5">
      {/* the bill, with a scanning light moving over it */}
      <div className="relative h-75 flex-[1_1_180px] overflow-hidden rounded-xl border border-line bg-white p-4.5 shadow-[0_18px_36px_-22px_rgba(17,24,39,0.4)]">
        <p className="heading text-sm font-bold">KL CEMENT AGENCIES</p>
        <p className="mt-0.5 mb-3.5 text-[10px] text-subtle">TAX INVOICE</p>
        <div className="grid gap-2">
          {FAKE_TEXT_LINES.map((width, i) => (
            <span key={i} className="block h-1.75 rounded bg-[#EEF0F3]" style={{ width: `${width}%` }} />
          ))}
        </div>
        <p className="tabular mt-4 text-right text-[13px] font-bold">GST ₹9,000</p>
        <div
          aria-hidden="true"
          className="absolute inset-x-0 h-9 animate-scan border-b-2 border-brand bg-[linear-gradient(180deg,transparent,rgba(79,70,229,0.25),transparent)]"
        />
      </div>

      {/* what the AI read, typed out one field at a time */}
      <div className="grid flex-[1_1_200px] gap-2">
        {READ_FIELDS.map((field, i) => (
          <div key={field.label} className="animate-slide-in rounded-[10px] border border-line bg-white px-3 py-2.5" style={delay(0.3 + i * 0.5)}>
            <p className="text-[11px] tracking-[0.06em] text-subtle uppercase">{field.label}</p>
            <p className={cn("mt-0.5 font-mono text-sm font-semibold", field.highlight ? "text-brand-hover" : "text-ink")}>
              <span
                className="inline-block animate-type overflow-hidden align-bottom whitespace-nowrap"
                style={delay(0.45 + i * 0.5)}
              >
                {field.value}
              </span>
            </p>
          </div>
        ))}
        <p className="mt-1 animate-pop text-[13px] font-semibold text-ok" style={delay(2.4)}>
          ✓ Read with high confidence
        </p>
      </div>
    </div>
  );
}

/* ---------------- Step 3: bills are joined to GSTR-2B rows ---------------- */

type Result = "green" | "amber" | "red";

const MATCH_ROWS: { bill: string; inPortal: string; result: Result }[] = [
  { bill: "ABC Paints · ₹18,000", inPortal: "ABC Paints · ₹18,000", result: "green" },
  { bill: "Sakthi Pipes · ₹3,960", inPortal: "Sakthi Pipes · ₹3,960", result: "green" },
  { bill: "KL Cement · ₹9,000", inPortal: "KL Cement · ₹900", result: "amber" },
  { bill: "XYZ Tools · ₹5,000", inPortal: "—  not filed", result: "red" },
];

const RESULT_STYLES: Record<Result, { box: string; line: string }> = {
  green: { box: "animate-turn-green", line: "#12B76A" },
  amber: { box: "animate-turn-amber", line: "#F79009" },
  red: { box: "animate-turn-red", line: "#F04438" },
};

export function MatchScene() {
  const box = "truncate rounded-[10px] border border-line bg-white px-3 py-2 text-[13px] font-semibold";

  return (
    <div className="mt-4 flex flex-1 flex-col justify-center">
      <div className="grid grid-cols-[minmax(0,1fr)_48px_minmax(0,1fr)] items-start sm:grid-cols-[minmax(0,1fr)_80px_minmax(0,1fr)]">
        <div>
          <p className="mb-2.5 text-xs font-semibold text-subtle">YOUR BILLS</p>
          <div className="grid gap-2.5">
            {MATCH_ROWS.map((row, i) => (
              <div key={row.bill} className={cn(box, RESULT_STYLES[row.result].box)} style={delay(0.9 + i * 0.4)}>
                {row.bill}
              </div>
            ))}
          </div>
        </div>

        {/* the connecting lines draw themselves from left to right:
            one 400-long dash starts pushed out of view and slides into place */}
        <svg viewBox="0 0 80 200" preserveAspectRatio="none" className="mt-7.25 h-50 w-full" aria-hidden="true">
          {MATCH_ROWS.map((row, i) => {
            const y = 22 + i * 50;
            const style = RESULT_STYLES[row.result];
            return (
              <path
                key={row.bill}
                className="animate-draw [stroke-dashoffset:400]"
                d={`M0 ${y} L80 ${y}`}
                fill="none"
                stroke={style.line}
                strokeWidth="2.5"
                strokeDasharray="400"
                style={delay(0.6 + i * 0.4)}
              />
            );
          })}
        </svg>

        <div>
          <p className="mb-2.5 text-xs font-semibold text-subtle">GSTR-2B</p>
          <div className="grid gap-2.5">
            {MATCH_ROWS.map((row, i) => (
              <div key={row.bill} className={cn(box, RESULT_STYLES[row.result].box)} style={delay(0.9 + i * 0.4)}>
                {row.inPortal}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5 flex animate-pop flex-wrap justify-center gap-2 text-[13px] font-semibold" style={delay(2.5)}>
        <span className="rounded-full bg-ok-bg px-2.5 py-1 text-ok">19 matched</span>
        <span className="rounded-full bg-warn-bg px-2.5 py-1 text-warn">2 mismatch</span>
        <span className="rounded-full bg-bad-bg px-2.5 py-1 text-bad">3 missing</span>
        <span className="rounded-full bg-info-bg px-2.5 py-1 text-info">1 only in 2B</span>
      </div>
    </div>
  );
}

/* ---------------- Step 4: the money at risk and a supplier message ---------------- */

const AT_RISK = 24_800;
const COUNT_UP_MS = 1500;

export function ExplainScene({ stepMs }: SceneProps) {
  const riskShown = AT_RISK * Math.min(1, stepMs / COUNT_UP_MS);

  return (
    <div className="mt-4 flex flex-1 flex-col justify-center gap-3.5">
      <div className="flex animate-pop flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-5 py-4.5 text-white">
        <div>
          <p className="text-[13px] text-gray-400">Credit at risk</p>
          <p className="heading tabular mt-0.5 text-[34px] font-bold text-amber-400">{formatINR(riskShown)}</p>
        </div>
        <p className="text-sm text-gray-300">5 suppliers to contact</p>
      </div>

      {/* looks like a chat bubble */}
      <div
        className="max-w-[92%] animate-slide-in self-start rounded-[16px_16px_16px_4px] border border-line bg-white px-4 py-3.5 shadow-[0_12px_26px_-18px_rgba(17,24,39,0.4)]"
        style={delay(0.4)}
      >
        <p className="mb-1.5 text-[11px] font-semibold text-subtle">MESSAGE FOR KL CEMENT</p>
        <p className="animate-reveal text-sm leading-normal text-body" style={delay(0.7)}>
          Your invoice KLC/118/26 shows GST of ₹9,000, but your GSTR-1 shows ₹900. Please amend it in your next
          GSTR-1.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-[13px] font-semibold">
        <span className="animate-pop rounded-[10px] bg-brand px-3 py-2 text-white" style={delay(2.4)}>
          Download Excel
        </span>
        <span className="animate-pop rounded-[10px] border border-line-input bg-white px-3 py-2" style={delay(2.6)}>
          Download PDF
        </span>
        <span className="animate-pop rounded-[10px] border border-line-input bg-white px-3 py-2" style={delay(2.8)}>
          Share link
        </span>
      </div>
    </div>
  );
}

/* ---------------- shared ---------------- */

function CheckDot({ style }: { style?: CSSProperties }) {
  return (
    <span
      className="inline-flex size-5.5 flex-none animate-pop items-center justify-center rounded-full bg-ok-dot text-xs font-bold text-white"
      style={style}
    >
      ✓
    </span>
  );
}
