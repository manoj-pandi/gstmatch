"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { previewHref, type Preview } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { SAMPLE } from "@/lib/sample-data";
import { Gstr2bCard } from "./Gstr2bCard";
import { ReadyCard } from "./ReadyCard";
import { Card, CheckIcon, DropZone, FileRow, TipCard, UploadFrame } from "./UploadLayout";

// The Upload page in sample mode (?sample=1): the made-up business, with the
// design's upload playing out. Nothing is sent anywhere; a click on the drop
// zone plays it again.

type SampleFile = { name: string; at: number; start: number; duration: number; doneText?: string; error?: string };

// when each file appears, when its upload starts, and how long it takes (ms)
const FILES: SampleFile[] = [
  { name: "ABC_Paints_Nov.pdf", at: 0, start: 150, duration: 900, doneText: "Uploaded" },
  { name: "IMG_2026_1108_bill.jpg", at: 250, start: 400, duration: 1900, doneText: "Uploaded" },
  { name: "Purchase_Register_Nov.xlsx", at: 500, start: 650, duration: 1100, doneText: "18 rows" },
  { name: "KL_Cement_photo.heic", at: 750, start: 750, duration: 0, error: "This format isn’t supported. Export it as JPG and try again." },
];
const END = 2400;

const SAMPLE_2B = {
  file: { id: "sample-2b", kind: "gstr2b" as const, status: "saved" as const, name: "GSTR2B_33AAPFS1234K1Z5_112026.json", size: 182_000, rowCount: 22, warningCount: 0, uploadedAt: "2026-12-14T10:00:00.000Z" },
  invoices: 22,
  suppliers: 14,
  totalItc: 194_320,
  sections: { b2b: 22 },
  notUsed: {},
  skipped: [],
};

const prefersStill = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const SampleUpload = ({ preview }: { preview: Preview }) => {
  const [t, setT] = useState(0);
  const [run, setRun] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const play = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    setRun((n) => n + 1);
    if (prefersStill()) return setT(END);
    setT(0);
    timer.current = setInterval(() => {
      setT((now) => {
        const next = now + 50;
        if (next >= END && timer.current) clearInterval(timer.current);
        return Math.min(next, END);
      });
    }, 50);
  }, []);

  useEffect(() => {
    // starts on arrival, like the design; the first tick is a timer callback
    const first = setTimeout(play, 0);
    return () => {
      clearTimeout(first);
      if (timer.current) clearInterval(timer.current);
    };
  }, [play]);

  const progress = (file: SampleFile) => (file.error ? 0 : Math.max(0, Math.min(1, (t - file.start) / file.duration)));
  const shown = FILES.filter((file) => t >= file.at);
  const doneOk = (name: string) => {
    const file = FILES.find((f) => f.name === name);
    return Boolean(file && t >= file.at && progress(file) >= 1);
  };
  const uploading = shown.filter((file) => !file.error && progress(file) < 1).length;
  const allDone = t >= END;
  const aiBills = allDone ? 6 : (doneOk("ABC_Paints_Nov.pdf") ? 5 : 0) + (doneOk("IMG_2026_1108_bill.jpg") ? 1 : 0);

  return (
    <UploadFrame
      isSample
      clientName={SAMPLE.clientName}
      clientHref={previewHref("/dashboard", preview)}
      monthLabel={SAMPLE.month}
      main={
        <>
          <Gstr2bCard
            gstr2b={SAMPLE_2B}
            state={{ uploading: null, error: null }}
            onFile={play}
            onDismissError={() => {}}
            clientName={SAMPLE.clientName}
            onOpen={async () => {}}
          />
          <Card delay={0.08}>
            <h2 className="heading text-lg font-semibold">Purchase bills</h2>
            <p className="mt-1 text-sm text-subtle">PDFs, photos, or your purchase register as Excel or CSV.</p>
            <div className="mt-4">
              <DropZone
                accept=""
                onFiles={() => {}}
                onPick={play}
                label="Play the sample upload again"
                title={
                  <>
                    Drop files here or <span className="text-brand">browse</span>
                  </>
                }
                hint="PDF, JPG, PNG, XLSX, CSV · up to 10 MB each"
              />
            </div>
            <ul aria-live="polite" className="mt-4 flex min-h-[290px] flex-col gap-2.5">
              {shown.map((file) => {
                const p = progress(file);
                return (
                  <FileRow
                    key={`${run}-${file.name}`}
                    name={file.name}
                    error={file.error}
                    shake={Boolean(file.error)}
                    progress={file.error ? null : p}
                    status={
                      file.error ? undefined : p < 1 ? (
                        <span className="tabular flex-none text-subtle">{Math.round(p * 100)}%</span>
                      ) : (
                        <span className="inline-flex flex-none animate-pop-in items-center gap-1.5 font-semibold text-ok">
                          <CheckIcon />
                          {file.doneText}
                        </span>
                      )
                    }
                    onRemove={file.error ? () => {} : undefined}
                  />
                );
              })}
            </ul>
          </Card>
        </>
      }
      aside={
        <>
          <ReadyCard
            invoices={22}
            aiBills={aiBills}
            rows={doneOk("Purchase_Register_Nov.xlsx") ? 18 : 0}
            warnings={0}
            uploadingCount={allDone ? 0 : Math.max(1, uploading)}
            missing={[]}
            ready
            startHref={previewHref(routes.processing(SAMPLE_ID), preview)}
          />
          <TipCard />
        </>
      }
    />
  );
};
