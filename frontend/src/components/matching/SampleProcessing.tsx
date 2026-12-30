"use client";

import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/useLoopingClock";
import { previewHref, type Preview } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { SAMPLE } from "@/lib/sample-data";
import { ProcessingView, type ShownStep } from "./ProcessingView";
import { ResultsPreview } from "./ResultsPreview";

// The Processing page in sample mode: the made-up month plays out on a timer.
// Nothing is sent anywhere. "Replay demo" plays it again.

const STEP_MS = 900;
const COUNTS = { matched: SAMPLE.matched, mismatch: 2, missing_in_2b: 3, only_in_2b: 1 };

const STEPS = [
  { key: "reading", title: "Reading GSTR-2B", detail: "22 invoices from 14 suppliers" },
  { key: "ai", title: "Reading bills with AI", detail: "6 bills read · 4 checked automatically · 2 checked by you" },
  { key: "checking", title: "Checking columns and GSTINs", detail: `${SAMPLE.billsChecked} bills from 1 file` },
  { key: "matching", title: "Matching bills to GSTR-2B", detail: `${SAMPLE.billsChecked} bills compared` },
  { key: "writing", title: "Writing plain-language reasons", detail: `5 issues explained · ${SAMPLE.suppliersToContact} suppliers to contact` },
  { key: "done", title: "Matching complete", detail: "The report is ready" },
];
const COUNTED = STEPS.filter((step) => step.key !== "ai").length;

// activity lines and the step after which each appears
const LOG: [number, string][] = [
  [0, "Matching queued"],
  [1, "GSTR-2B read · 22 invoices"],
  [2, `${SAMPLE.billsChecked} bills checked`],
  [3, "INV/2026/001 ≈ INV-2026-001 · written differently"],
  [3, "KL Cement: GST ₹9,000 vs ₹900 in 2B"],
  [4, "XYZ Tools: not found in 2B"],
  [5, `${COUNTS.matched} matched · ${COUNTS.mismatch} mismatch · ${COUNTS.missing_in_2b} missing in 2B · ${COUNTS.only_in_2b} only in 2B`],
  [5, "Report ready"],
];
const TIMES = ["09:41:02", "09:41:03", "09:41:04", "09:41:05", "09:41:05", "09:41:06", "09:41:07", "09:41:07"];

export const SampleProcessing = ({ preview }: { preview: Preview }) => {
  const reduceMotion = usePrefersReducedMotion();
  const [shown, setShown] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (shown >= COUNTED) return;
    const timer = setTimeout(() => setShown((value) => value + 1), reduceMotion ? 0 : STEP_MS);
    return () => clearTimeout(timer);
  }, [shown, round, reduceMotion]);

  const finished = shown >= COUNTED;
  let index = 0;
  const steps: ShownStep[] = STEPS.map((step) => {
    // read and checked on the Review page before matching starts
    if (step.key === "ai") return { ...step, state: "done" };
    const position = index++;
    const state = position < shown || (finished && position === COUNTED - 1) ? "done" : position === shown ? "active" : "waiting";
    return { ...step, detail: state === "waiting" ? "Waiting…" : step.detail, state };
  });

  return (
    <ProcessingView
      clientName={SAMPLE.clientName}
      clientHref={previewHref(routes.dashboard, preview)}
      monthLabel={SAMPLE.month}
      isSample
      steps={steps}
      pct={finished ? 100 : Math.round(((shown + 0.5) / COUNTED) * 100)}
      finished={finished}
      activity={LOG.map(([at, message], i) => ({ at, time: TIMES[i], message }))
        .filter(({ at }) => at <= shown)
        .map(({ time, message }) => ({ time, message }))
        .reverse()}
      done={{
        atRisk: SAMPLE.atRisk,
        suppliersToContact: SAMPLE.suppliersToContact,
        matched: SAMPLE.matched,
        billsCompared: SAMPLE.billsChecked,
        reportHref: previewHref(routes.report(SAMPLE_ID), preview),
        filesHref: previewHref(routes.period(SAMPLE_ID), preview),
      }}
      preview={<ResultsPreview counts={COUNTS} />}
      onReplay={() => {
        setShown(0);
        setRound((value) => value + 1);
      }}
    />
  );
};
