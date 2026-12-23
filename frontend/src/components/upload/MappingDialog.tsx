"use client";

import { useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { Button } from "@/components/ui/Button";
import { CloseButton, Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { type Mapping, type MappingResult, showCell, type StagedFile } from "@/lib/periods";
import { CheckIcon } from "./UploadLayout";

// Step 2 of a purchase file: "which column is which?". The suggestion comes
// from the server (last month's choice, or a guess from the header names);
// the preview shows the first 10 rows the way they'll be saved.

type Props = {
  staged: StagedFile;
  onClose: () => void; // the file stays staged; "Check columns" opens this again
  onSaved: (result: MappingResult) => void;
  onExpired: (message: string) => void;
};

// 0 -> "A", 27 -> "AB": the column letters Excel shows
const columnLetter = (index: number): string =>
  (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

const MONO_FIELDS = new Set(["supplierGstin", "invoiceNo"]);
const AMOUNT_FIELDS = new Set(["taxableValue", "igst", "cgst", "sgst", "cess", "total"]);

export const MappingDialog = ({ staged, onClose, onSaved, onExpired }: Props) => {
  const [mapping, setMapping] = useState<Mapping>(staged.mapping);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakes, setShakes] = useState(0);
  const [result, setResult] = useState<MappingResult | null>(null);

  const missing = staged.fields.filter((field) => field.required && mapping[field.key] == null);
  const mapped = staged.fields.filter((field) => mapping[field.key] != null);

  const pickColumn = (key: string, value: string) => {
    setError(null);
    const column = value === "" ? null : Number(value);
    setMapping((prev) => {
      const next = { ...prev, [key]: column };
      // one column can only mean one thing: the field that had it lets go
      if (column !== null) {
        for (const other of Object.keys(next)) if (other !== key && next[other] === column) next[other] = null;
      }
      return next;
    });
  };

  const save = async () => {
    if (missing.length) {
      setError(`Pick the column for ${missing.map((field) => field.label).join(", ")}.`);
      setShakes((n) => n + 1);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api<MappingResult>(`/api/purchase-files/${staged.file.id}/mapping`, { method: "POST", body: { mapping } });
      setResult(saved);
      onSaved(saved);
    } catch (saveError) {
      if (saveError instanceof ApiError && saveError.status === 410) return onExpired(saveError.message);
      setError(saveError instanceof Error ? saveError.message : "Couldn’t save the rows. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} labelledBy="mapping-title" className="sm:max-w-[760px]">
      <div className="flex max-h-[88vh] flex-col sm:max-h-[min(82vh,860px)]">
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 pt-5 pb-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="mapping-title" className="heading text-xl font-bold">
              {result ? "Rows saved" : "Check the columns"}
            </h2>
            <p className="mt-1 truncate text-sm text-subtle" title={staged.file.name}>
              {staged.file.name} · {staged.rowCount.toLocaleString("en-IN")} rows under the headings in row {staged.headerRow}
            </p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        {result ? (
          <ResultView result={result} />
        ) : (
          <div className="overflow-y-auto px-5 py-4 sm:px-6">
            <p
              className={cn(
                "rounded-[10px] px-3.5 py-2.5 text-sm",
                staged.mappingSource === "saved" ? "bg-ok-bg text-ok" : "bg-brand-tint text-brand-hover",
              )}
            >
              {staged.mappingSource === "saved"
                ? "These are the columns you picked last time for this client."
                : "We matched the columns by their names. Check them, then save."}
            </p>

            <div className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {staged.fields.map((field) => {
                const id = `map-${field.key}`;
                const isMissing = field.required && mapping[field.key] == null;
                return (
                  <div key={field.key}>
                    <label htmlFor={id} className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      {field.label}
                      {field.required && <span className="text-[11px] font-semibold text-bad">Required</span>}
                    </label>
                    <select
                      id={id}
                      value={mapping[field.key] ?? ""}
                      onChange={(event) => pickColumn(field.key, event.target.value)}
                      aria-invalid={isMissing && error !== null ? true : undefined}
                      className={cn(
                        "mt-1 w-full cursor-pointer rounded-[10px] border bg-white px-3 py-2.5 text-sm outline-none focus-visible:border-brand",
                        isMissing && error !== null ? "border-bad" : "border-line-input",
                      )}
                    >
                      <option value="">{field.required ? "Pick a column" : "Not in this file"}</option>
                      {staged.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {columnLetter(index)} · {header}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <h3 className="mt-5 text-sm font-semibold">
              First {Math.min(10, staged.preview.length)} rows, as they’ll be saved
            </h3>
            {mapped.length ? (
              <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-line">
                <table className="w-full min-w-max border-collapse text-left text-[13px]">
                  <thead className="sticky top-0 bg-canvas text-subtle">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Row
                      </th>
                      {mapped.map((field) => (
                        <th key={field.key} scope="col" className={cn("px-3 py-2 font-semibold", AMOUNT_FIELDS.has(field.key) && "text-right")}>
                          {field.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {staged.preview.map((row) => (
                      <tr key={row.row} className="border-t border-[#EEF0F3]">
                        <td className="tabular px-3 py-2 text-subtle">{row.row}</td>
                        {mapped.map((field) => (
                          <td
                            key={field.key}
                            className={cn(
                              "max-w-56 truncate px-3 py-2",
                              MONO_FIELDS.has(field.key) && "font-mono",
                              AMOUNT_FIELDS.has(field.key) && "tabular text-right",
                            )}
                          >
                            {showCell(row.cells[mapping[field.key] as number])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-2 text-sm text-subtle">Pick a column above to see the rows.</p>
            )}

            {error && (
              <div key={shakes} className="mt-4 animate-shake">
                <FormError message={error} />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-5 py-4 sm:px-6">
          {result ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose}>
                Not now
              </Button>
              <Button
                onClick={save}
                disabled={saving}
                aria-disabled={missing.length > 0 || undefined}
                className={cn(missing.length > 0 && "bg-[#A5B4FC] hover:bg-[#A5B4FC] hover:shadow-none")}
              >
                {saving && <Spinner />}
                Save {staged.rowCount.toLocaleString("en-IN")} rows
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
};

const ResultView = ({ result }: { result: MappingResult }) => (
  <div className="overflow-y-auto px-5 py-5 sm:px-6">
    <div className="flex items-center gap-3">
      <span className="inline-flex size-10 flex-none animate-pop-in items-center justify-center rounded-full bg-ok-bg text-ok">
        <CheckIcon size={20} />
      </span>
      <div>
        <p className="text-base font-semibold">
          {result.saved.toLocaleString("en-IN")} row{result.saved === 1 ? "" : "s"} saved
        </p>
        {result.skipped > 0 && (
          <p className="text-sm text-subtle">
            {result.skipped} empty or total row{result.skipped === 1 ? " was" : "s were"} skipped.
          </p>
        )}
      </div>
    </div>

    {result.rowsWithProblems > 0 ? (
      <>
        <p className="mt-5 text-sm text-muted">
          <span className="font-semibold text-warn">
            {result.rowsWithProblems} row{result.rowsWithProblems === 1 ? " needs" : "s need"} a look.
          </span>{" "}
          They’re saved anyway; fix them in the file and upload it again, or check them during review.
        </p>
        <ul className="mt-3 flex flex-col divide-y divide-[#EEF0F3] rounded-xl border border-line">
          {result.problems.map((problem, index) => (
            <li key={index} className="flex gap-3 px-3.5 py-2.5 text-sm">
              <span className="tabular w-14 flex-none text-subtle">Row {problem.row}</span>
              <span>{problem.message}</span>
            </li>
          ))}
        </ul>
        {result.problemCount > result.problems.length && (
          <p className="mt-2 text-[13px] text-subtle">
            And {(result.problemCount - result.problems.length).toLocaleString("en-IN")} more.
          </p>
        )}
      </>
    ) : (
      <p className="mt-4 text-sm text-ok">Every row looks right.</p>
    )}
  </div>
);
