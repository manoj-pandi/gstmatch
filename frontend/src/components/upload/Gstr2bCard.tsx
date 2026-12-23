"use client";

import { useRef, useState } from "react";
import { formatINR } from "@/lib/format";
import type { PeriodSummary } from "@/lib/periods";
import { type Gstr2bMismatch, Gstr2bAlert } from "./Gstr2bAlert";
import { Card, DropZone, FileRow } from "./UploadLayout";

// The GSTR-2B: one file a month (JSON or Excel from the GST portal).
// A new upload replaces the old one.

export type Gstr2bState = {
  uploading: { name: string; progress: number } | null;
  // mismatch: the file is for another GSTIN or month (shown as an alert card)
  error: { name: string; message: string; count: number; mismatch?: Gstr2bMismatch | null } | null;
};

type Props = {
  gstr2b: PeriodSummary["gstr2b"];
  state: Gstr2bState;
  onFile: (file: File) => void;
  onDismissError: () => void;
  clientName: string;
  onOpen: (clientId: string | null, month: string) => Promise<void>;
  disabled?: boolean;
};

const SECTION_NAMES: Record<string, string> = { isd: "ISD", isda: "ISD amendment", impg: "import", impgsez: "SEZ import", cdnra: "amended note", ecom: "e-commerce", ecoma: "e-commerce amendment" };

// "N invoices found · M suppliers · ₹X total ITC"
export const gstr2bLine = (gstr2b: NonNullable<PeriodSummary["gstr2b"]>) =>
  `${gstr2b.invoices.toLocaleString("en-IN")} invoice${gstr2b.invoices === 1 ? "" : "s"} found · ${gstr2b.suppliers} supplier${gstr2b.suppliers === 1 ? "" : "s"} · ${formatINR(gstr2b.totalItc)} total ITC`;

export const Gstr2bCard = ({ gstr2b, state, onFile, onDismissError, clientName, onOpen, disabled }: Props) => {
  const [help, setHelp] = useState(false);
  const replaceInput = useRef<HTMLInputElement>(null);
  const notUsed = gstr2b ? Object.entries(gstr2b.notUsed) : [];

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="heading text-lg font-semibold">GSTR-2B</h2>
          <p className="mt-1 text-sm text-subtle">Download it from the GST portal (Returns → GSTR-2B) as JSON or Excel.</p>
        </div>
        <button
          type="button"
          aria-expanded={help}
          aria-controls="gstr2b-help"
          onClick={() => setHelp((open) => !open)}
          className="cursor-pointer text-sm font-semibold text-brand hover:text-brand-hover"
        >
          Where do I find this?
        </button>
      </div>
      {help && (
        <ol id="gstr2b-help" className="mt-3 list-decimal animate-slide-in rounded-xl bg-canvas py-3 pr-4 pl-8 text-sm leading-relaxed text-muted">
          <li>Log in at gst.gov.in with the client’s GST login.</li>
          <li>Go to Services → Returns → Returns Dashboard, and pick the year and month.</li>
          <li>Under GSTR-2B, click View, then Download GSTR-2B (JSON) or Generate Excel file.</li>
          <li>Upload the downloaded file here as it is.</li>
        </ol>
      )}

      <div className="mt-4">
        {state.uploading ? (
          <ul aria-live="polite">
            <FileRow
              name={state.uploading.name}
              progress={state.uploading.progress}
              status={<span className="tabular text-subtle">{state.uploading.progress >= 1 ? "Reading…" : `${Math.round(state.uploading.progress * 100)}%`}</span>}
            />
          </ul>
        ) : gstr2b ? (
          <div className="flex flex-wrap items-center gap-3.5 rounded-xl border border-brand-soft bg-[#F5F7FF] px-4 py-3.5 sm:flex-nowrap">
            <span className="inline-flex size-10 flex-none items-center justify-center rounded-[10px] bg-brand">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M5 12l5 5 9-10" className="animate-draw-check [stroke-dasharray:24]" />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold" title={gstr2b.file.name}>
                {gstr2b.file.name}
              </p>
              <p className="tabular mt-0.5 text-[13px] text-brand-hover">{gstr2bLine(gstr2b)}</p>
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={() => replaceInput.current?.click()}
              className="cursor-pointer rounded-lg border border-brand-soft bg-white px-3 py-2 text-[13px] font-semibold text-ink hover:shadow-[inset_0_0_0_999px_rgba(11,18,32,0.05)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Replace
            </button>
            <input
              ref={replaceInput}
              type="file"
              accept=".json,.xlsx,application/json"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onFile(file);
                event.target.value = "";
              }}
            />
          </div>
        ) : (
          <DropZone
            compact
            accept=".json,.xlsx,application/json"
            onFiles={([file]) => onFile(file)}
            disabled={disabled}
            label="Choose the GSTR-2B file"
            title={
              <>
                Drop the GSTR-2B here or <span className="text-brand">browse</span>
              </>
            }
            hint="JSON or XLSX from the GST portal · up to 10 MB"
          />
        )}

        {state.error?.mismatch && (
          <Gstr2bAlert
            mismatch={state.error.mismatch}
            fileName={state.error.name}
            clientName={clientName}
            onOpen={onOpen}
            onFile={onFile}
            onDismiss={onDismissError}
            shakeKey={state.error.count}
          />
        )}
        {state.error && !state.error.mismatch && (
          <ul className="mt-3">
            <FileRow
              key={state.error.count}
              name={state.error.name}
              error={state.error.message}
              shake
              onRemove={onDismissError}
              removeLabel="Dismiss"
            />
          </ul>
        )}

        {gstr2b && !state.uploading && (notUsed.length > 0 || gstr2b.skipped.length > 0) && (
          <p className="mt-2.5 text-[13px] leading-relaxed text-subtle">
            {notUsed.length > 0 &&
              `Not used yet: ${notUsed.map(([section, count]) => `${count} ${SECTION_NAMES[section] ?? section.toUpperCase()} document${count === 1 ? "" : "s"}`).join(", ")}. `}
            {gstr2b.skipped.length > 0 && `${gstr2b.skipped.length} document${gstr2b.skipped.length === 1 ? "" : "s"} couldn’t be read: ${gstr2b.skipped[0]}`}
          </p>
        )}
      </div>
    </Card>
  );
};
