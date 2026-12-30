"use client";

import Link from "next/link";
import { DEMO_BADGE } from "@/lib/bills";
import { BILL_ACCEPT, type BillFile, MAX_PURCHASE_FILES, MAX_UPLOAD_MB, type SourceFile } from "@/lib/periods";
import { Card, CheckIcon, DropZone, FileRow } from "./UploadLayout";

// Purchase bills: the purchase register as Excel or CSV (up to 10 files a
// month), and, when AI reading is on (Module 6, demo only), PDF and photo
// bills that Gemini reads into the same rows.

// A file being sent, or one the browser or server refused (not saved anywhere).
export type LocalUpload = {
  key: string;
  name: string;
  progress: number;
  error?: string;
  errorCount?: number; // changes on each new error, to replay the shake
};

type Props = {
  files: SourceFile[];
  bills: BillFile[];
  // AI reading is switched on for this server (and has a key)
  aiEnabled: boolean;
  reviewHref: string;
  uploads: LocalUpload[];
  removing: string[]; // ids being removed
  onFiles: (files: File[]) => void;
  onCheckColumns: (file: SourceFile) => void;
  onRemove: (file: SourceFile) => void;
  onDismiss: (key: string) => void;
  disabled?: boolean;
};

const rows = (n: number) => `${n.toLocaleString("en-IN")} row${n === 1 ? "" : "s"}`;

export const DemoBadge = ({ className = "" }: { className?: string }) => (
  <span className={`inline-flex flex-none items-center rounded-full border border-warn-line bg-warn-bg px-2.5 py-0.5 text-xs font-semibold text-warn ${className}`}>
    {DEMO_BADGE}
  </span>
);

const Spinner = () => <span className="size-3.5 flex-none animate-spin-fast rounded-full border-2 border-brand-soft border-t-brand" aria-hidden="true" />;

// one bill's progress: Uploaded -> Reading with AI -> Ready / Needs review / Couldn't read
const BillRow = ({ bill, reviewHref, onRemove }: { bill: BillFile; reviewHref: string; onRemove?: () => void }) => {
  const status =
    bill.status === "reading" ? (
      <span className="inline-flex flex-none items-center gap-1.5 font-semibold text-brand-hover">
        <Spinner />
        Reading with AI…
      </span>
    ) : bill.status === "saved" ? (
      <span className="inline-flex flex-none animate-pop-in items-center gap-1.5 font-semibold text-ok">
        <CheckIcon />
        Ready
      </span>
    ) : (
      <Link href={reviewHref} className="flex-none font-semibold text-brand hover:text-brand-hover">
        {bill.status === "review" ? "Review →" : "Type it in →"}
      </Link>
    );
  const detail =
    bill.status === "reading" ? (
      <p className="mt-0.5 text-[13px] text-subtle">Uploaded · Gemini is reading it (about 10 seconds a bill)</p>
    ) : bill.status === "review" ? (
      <p className="mt-0.5 text-[13px] text-warn">Needs review: some values weren’t clear</p>
    ) : bill.status === "unreadable" ? (
      <p className="mt-0.5 text-[13px] text-bad">Couldn’t read: {bill.error ?? "type the values in, or remove it."}</p>
    ) : (
      <p className="mt-0.5 text-[13px] text-subtle">{bill.autoChecked ? "Read by AI · checked automatically" : "Read by AI · checked by you"}</p>
    );
  return <FileRow name={bill.name} progress={bill.status === "saved" ? 1 : null} status={status} detail={detail} onRemove={onRemove} />;
};

export const PurchaseCard = ({ files, bills, aiEnabled, reviewHref, uploads, removing, onFiles, onCheckColumns, onRemove, onDismiss, disabled }: Props) => {
  const full = files.length >= MAX_PURCHASE_FILES;
  return (
    <Card delay={0.08}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="heading text-lg font-semibold">Purchase bills</h2>
        {aiEnabled && <DemoBadge />}
      </div>
      <p className="mt-1 text-sm text-subtle">
        {aiEnabled
          ? "Your purchase register as Excel or CSV, or PDF and photo bills for the AI to read. Sample bills only: AI reading is a demo."
          : "Your purchase register as Excel or CSV. Reading PDFs and photos comes in a later update."}
      </p>
      <div className="mt-4">
        <DropZone
          multiple
          accept={`.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet${aiEnabled ? `,${BILL_ACCEPT}` : ""}`}
          onFiles={onFiles}
          disabled={disabled}
          label={aiEnabled ? "Choose purchase register files or bills" : "Choose purchase register files"}
          title={
            <>
              Drop files here or <span className="text-brand">browse</span>
            </>
          }
          hint={
            full && !aiEnabled
              ? `This month has ${MAX_PURCHASE_FILES} files, the most allowed. Remove one to add another.`
              : aiEnabled
                ? `XLSX or CSV · PDF, JPG, PNG or WEBP bills · up to ${MAX_UPLOAD_MB} MB each`
                : `XLSX or CSV · up to ${MAX_UPLOAD_MB} MB each`
          }
        />
      </div>

      {(files.length > 0 || bills.length > 0 || uploads.length > 0) && (
        <ul aria-live="polite" className="mt-4 flex flex-col gap-2.5">
          {files.map((file) =>
            file.status === "staged" ? (
              <FileRow
                key={file.id}
                name={file.name}
                status={
                  <button
                    type="button"
                    onClick={() => onCheckColumns(file)}
                    className="flex-none cursor-pointer font-semibold text-brand hover:text-brand-hover"
                  >
                    Check columns
                  </button>
                }
                detail={<p className="mt-0.5 text-[13px] text-warn">{rows(file.rowCount)} read · confirm the columns to save them</p>}
                onRemove={removing.includes(file.id) ? undefined : () => onRemove(file)}
              />
            ) : (
              <FileRow
                key={file.id}
                name={file.name}
                progress={1}
                status={
                  <span className="inline-flex flex-none animate-pop-in items-center gap-1.5 font-semibold text-ok">
                    <CheckIcon />
                    {rows(file.rowCount)}
                  </span>
                }
                detail={
                  file.warningCount > 0 ? (
                    <p className="mt-0.5 text-[13px] text-warn">
                      {rows(file.warningCount)} with a warning, saved anyway
                    </p>
                  ) : null
                }
                onRemove={removing.includes(file.id) ? undefined : () => onRemove(file)}
              />
            ),
          )}
          {bills.map((bill) => (
            <BillRow key={bill.id} bill={bill} reviewHref={reviewHref} onRemove={removing.includes(bill.id) ? undefined : () => onRemove(bill)} />
          ))}
          {uploads.map((upload) => (
            <FileRow
              key={`${upload.key}-${upload.errorCount ?? 0}`}
              name={upload.name}
              error={upload.error}
              shake={Boolean(upload.error)}
              progress={upload.error ? null : upload.progress}
              status={
                upload.error ? undefined : (
                  <span className="tabular flex-none text-subtle">{upload.progress >= 1 ? "Reading…" : `${Math.round(upload.progress * 100)}%`}</span>
                )
              }
              onRemove={upload.error ? () => onDismiss(upload.key) : undefined}
              removeLabel="Dismiss"
            />
          ))}
        </ul>
      )}
    </Card>
  );
};
