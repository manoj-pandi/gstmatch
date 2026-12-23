"use client";

import { ArrowRight, TriangleAlert, X } from "lucide-react";
import { useRef, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { checkGstin } from "@/lib/gstin";
import { monthLabel, monthChoices } from "@/lib/periods";

// The GSTR-2B was for another GSTIN or another month. Shows both values side by
// side and the way out: open the right client or month, or pick another file.

type WrongGstin = {
  code: "gstr2b_wrong_gstin";
  fileGstin: string;
  clientGstin: string;
  fileMonth: string;
  otherClient?: { id: string; name: string };
};
type WrongMonth = { code: "gstr2b_wrong_month"; fileMonth: string; periodMonth: string };
export type Gstr2bMismatch = WrongGstin | WrongMonth;

const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

// The error's details, if they describe a mismatch this alert can show.
export const readMismatch = (details: Record<string, unknown> | undefined): Gstr2bMismatch | null => {
  if (!details) return null;
  if (details.code === "gstr2b_wrong_gstin" && isText(details.fileGstin) && isText(details.clientGstin) && isText(details.fileMonth)) {
    const other = details.otherClient as { id?: unknown; name?: unknown } | undefined;
    return {
      code: "gstr2b_wrong_gstin",
      fileGstin: details.fileGstin,
      clientGstin: details.clientGstin,
      fileMonth: details.fileMonth,
      otherClient: other && isText(other.id) && isText(other.name) ? { id: other.id, name: other.name } : undefined,
    };
  }
  if (details.code === "gstr2b_wrong_month" && isText(details.fileMonth) && isText(details.periodMonth)) {
    return { code: "gstr2b_wrong_month", fileMonth: details.fileMonth, periodMonth: details.periodMonth };
  }
  return null;
};

const stateOf = (gstin: string) => {
  const result = checkGstin(gstin);
  return result.ok ? result.stateName : null;
};

// "Acme Traders’", "Sri Murugan Hardware’s"
const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

// a month that has started (the backend refuses future months)
const canOpenMonth = (month: string) => month <= monthChoices()[0];

type Props = {
  mismatch: Gstr2bMismatch;
  fileName: string;
  clientName: string;
  // opens that client's month and carries the file there; resolves when navigation starts
  onOpen: (clientId: string | null, month: string) => Promise<void>;
  onFile: (file: File) => void;
  onDismiss: () => void;
  shakeKey: number;
};

export const Gstr2bAlert = ({ mismatch, fileName, clientName, onOpen, onFile, onDismiss, shakeKey }: Props) => {
  const input = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  const wrongGstin = mismatch.code === "gstr2b_wrong_gstin";
  const title = wrongGstin ? "This GSTR-2B belongs to a different GSTIN" : "This GSTR-2B is for a different month";

  // where "Open … →" goes, if anywhere
  const target = wrongGstin
    ? mismatch.otherClient && canOpenMonth(mismatch.fileMonth)
      ? { clientId: mismatch.otherClient.id, month: mismatch.fileMonth, label: `Open ${possessive(mismatch.otherClient.name)} ${monthLabel(mismatch.fileMonth)}` }
      : null
    : canOpenMonth(mismatch.fileMonth)
      ? { clientId: null, month: mismatch.fileMonth, label: `Open ${monthLabel(mismatch.fileMonth)}` }
      : null;

  const open = async () => {
    if (!target) return;
    setOpening(true);
    setOpenError(null);
    try {
      await onOpen(target.clientId, target.month);
    } catch (error) {
      setOpening(false);
      setOpenError(error instanceof Error ? error.message : "Couldn’t open that month. Please try again.");
    }
  };

  return (
    <div
      key={shakeKey}
      role="alert"
      className="mt-3 animate-pop rounded-xl border border-warn-line bg-warn-bg p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-white ring-1 ring-warn-line">
          <TriangleAlert aria-hidden="true" className="size-[18px] text-warn-dot" strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="pt-1.5 text-[15px] leading-snug font-semibold text-warn">{title}</h3>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss"
              className="-mt-0.5 -mr-1.5 flex size-8 flex-none cursor-pointer items-center justify-center rounded-lg text-warn/70 hover:bg-white/70 hover:text-warn"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          <p className="mt-0.5 truncate text-[13px] text-subtle" title={fileName}>
            {fileName}
          </p>
        </div>
      </div>

      <dl className="mt-3.5 grid gap-2 sm:grid-cols-2">
        {wrongGstin ? (
          <>
            <Fact label="In the file" value={mismatch.fileGstin} note={stateOf(mismatch.fileGstin)} mono />
            <Fact label="This client" value={mismatch.clientGstin} note={stateOf(mismatch.clientGstin) ? `${clientName} · ${stateOf(mismatch.clientGstin)}` : clientName} mono />
          </>
        ) : (
          <>
            <Fact label="In the file" value={monthLabel(mismatch.fileMonth)} />
            <Fact label="This page" value={monthLabel(mismatch.periodMonth)} note={clientName} />
          </>
        )}
      </dl>

      <p className="mt-3 text-sm leading-relaxed text-body">
        {wrongGstin ? (
          mismatch.otherClient ? (
            <>
              This file is for <strong className="font-semibold text-ink">{mismatch.otherClient.name}</strong>, another of your clients.
            </>
          ) : (
            <>
              Check you picked the right client, or download the GSTR-2B for <span className="font-mono text-[13px] text-ink">{mismatch.clientGstin}</span>.
            </>
          )
        ) : (
          <>
            Upload the GSTR-2B for {monthLabel(mismatch.periodMonth)}
            {target ? `, or open ${monthLabel(mismatch.fileMonth)} and use this file there.` : "."}
          </>
        )}
      </p>

      {openError && <p className="mt-2 text-sm font-medium text-bad">{openError}</p>}

      <div className="mt-3.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {target && (
          <button
            type="button"
            onClick={() => void open()}
            disabled={opening}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-brand px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-hover active:scale-[0.98] disabled:cursor-wait disabled:opacity-80"
          >
            {opening ? <Spinner /> : null}
            {target.label}
            {!opening && <ArrowRight aria-hidden="true" className="size-4" />}
          </button>
        )}
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="inline-flex cursor-pointer items-center justify-center rounded-[10px] border border-warn-line bg-white px-3.5 py-2 text-sm font-semibold text-ink transition hover:bg-gray-50 active:scale-[0.98]"
        >
          Choose another file
        </button>
        <input
          ref={input}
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
    </div>
  );
};

const Fact = ({ label, value, note, mono }: { label: string; value: string; note?: string | null; mono?: boolean }) => (
  <div className="min-w-0 rounded-lg border border-warn-line/70 bg-white px-3.5 py-2.5">
    <dt className="text-xs font-medium text-subtle">{label}</dt>
    <dd className={mono ? "mt-0.5 font-mono text-[15px] font-medium tracking-wide break-all text-ink" : "mt-0.5 text-[15px] font-semibold text-ink"}>{value}</dd>
    {note && <dd className="mt-0.5 truncate text-xs text-muted">{note}</dd>}
  </div>
);
