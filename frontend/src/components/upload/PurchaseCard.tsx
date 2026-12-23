"use client";

import { MAX_PURCHASE_FILES, MAX_UPLOAD_MB, type SourceFile } from "@/lib/periods";
import { Card, CheckIcon, DropZone, FileRow } from "./UploadLayout";

// Purchase bills: the purchase register as Excel or CSV (up to 10 files a
// month). PDFs and photos are refused for now (AI reading is Module 6).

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
  uploads: LocalUpload[];
  removing: string[]; // ids being removed
  onFiles: (files: File[]) => void;
  onCheckColumns: (file: SourceFile) => void;
  onRemove: (file: SourceFile) => void;
  onDismiss: (key: string) => void;
  disabled?: boolean;
};

const rows = (n: number) => `${n.toLocaleString("en-IN")} row${n === 1 ? "" : "s"}`;

export const PurchaseCard = ({ files, uploads, removing, onFiles, onCheckColumns, onRemove, onDismiss, disabled }: Props) => {
  const full = files.length >= MAX_PURCHASE_FILES;
  return (
    <Card delay={0.08}>
      <h2 className="heading text-lg font-semibold">Purchase bills</h2>
      <p className="mt-1 text-sm text-subtle">Your purchase register as Excel or CSV. Reading PDFs and photos comes in a later update.</p>
      <div className="mt-4">
        <DropZone
          multiple
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onFiles={onFiles}
          disabled={disabled || full}
          label="Choose purchase register files"
          title={
            <>
              Drop files here or <span className="text-brand">browse</span>
            </>
          }
          hint={full ? `This month has ${MAX_PURCHASE_FILES} files, the most allowed. Remove one to add another.` : `XLSX or CSV · up to ${MAX_UPLOAD_MB} MB each`}
        />
      </div>

      {(files.length > 0 || uploads.length > 0) && (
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
