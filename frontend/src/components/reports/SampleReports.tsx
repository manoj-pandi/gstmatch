"use client";

import type { Preview } from "@/lib/preview";
import { previewHref } from "@/lib/preview";
import type { ReportList, ReportRow } from "@/lib/reports";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { SAMPLE } from "@/lib/sample-data";
import { toast } from "@/lib/toast";
import { ReportsView } from "./ReportsView";

// Reports in sample mode: four made-up months, no API calls. November agrees
// with the sample Report; October's risk was won back in November.

const month = (id: string, label: string, monthKey: string, over: Partial<ReportRow>): ReportRow => ({
  id,
  month: monthKey,
  monthLabel: label,
  status: "all_settled",
  statusLabel: "All settled",
  hasResults: true,
  matchedAt: null,
  bills: 0,
  matched: 0,
  safeToClaim: 0,
  atRiskMatched: 0,
  atRiskNow: 0,
  resolvedAmount: 0,
  resolvedCount: 0,
  resolvedIn: [],
  ...over,
});

const LIST: ReportList = {
  client: { id: "sample", name: SAMPLE.clientName, gstin: SAMPLE.gstin },
  summary: { monthsChecked: 4, range: "Aug to Nov 2026", safeToClaim: 665_250, wonBack: 8_500, stillAtRisk: SAMPLE.atRisk, atRiskMonths: [SAMPLE.month] },
  months: [
    month(SAMPLE_ID, "November 2026", "2026-11", {
      status: "needs_action",
      statusLabel: `Waiting on ${SAMPLE.suppliersToContact} suppliers`,
      matchedAt: "2026-12-12T10:30:00.000Z",
      bills: SAMPLE.billsChecked,
      matched: SAMPLE.matched,
      safeToClaim: SAMPLE.safeToClaim,
      atRiskMatched: SAMPLE.atRisk,
      atRiskNow: SAMPLE.atRisk,
    }),
    month("sample-oct", "October 2026", "2026-10", {
      matchedAt: "2026-11-11T10:30:00.000Z",
      bills: 22,
      matched: 20,
      safeToClaim: 176_450,
      atRiskMatched: 6_400,
      resolvedAmount: 6_400,
      resolvedCount: 2,
      resolvedIn: ["November 2026"],
    }),
    month("sample-sep", "September 2026", "2026-09", {
      matchedAt: "2026-10-12T10:30:00.000Z",
      bills: 20,
      matched: 19,
      safeToClaim: 161_900,
      atRiskMatched: 2_100,
      resolvedAmount: 2_100,
      resolvedCount: 1,
      resolvedIn: ["October 2026"],
    }),
    month("sample-aug", "August 2026", "2026-08", { matchedAt: "2026-09-10T10:30:00.000Z", bills: 18, matched: 18, safeToClaim: 142_300 }),
  ],
};

export const SampleReports = ({ preview }: { preview: Preview }) => (
  <ReportsView
    list={LIST}
    isSample
    newHref={previewHref(routes.upload, preview)}
    // every sample month opens the one sample report
    hrefOf={() => previewHref(routes.report(SAMPLE_ID), preview)}
    onDownload={async () => {
      toast.info("Excel download works on your own reports. Log in and match a month to try it.");
      return false;
    }}
  />
);
