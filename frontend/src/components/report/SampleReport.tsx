"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { DEFAULT_QUERY, type ReportQuery, type SupplierMessages } from "@/lib/reports";
import { previewHref, type Preview } from "@/lib/preview";
import { routes, SAMPLE_ID, SAMPLE_SHARE_TOKEN } from "@/lib/routes";
import { SAMPLE } from "@/lib/sample-data";
import { toast } from "@/lib/toast";
import { ReportView } from "./ReportView";
import type { ShareApi } from "./SharePopover";
import { SAMPLE_NUMBERS, SAMPLE_PAGE_SIZE, SAMPLE_SUPPLIERS, SAMPLE_TOTALS, sampleQuery } from "./sampleData";

// The Report in sample mode: the made-up month, everything in memory, no API calls.

export const SampleReport = ({ preview }: { preview: Preview }) => {
  const [query, setQuery] = useState<ReportQuery>(DEFAULT_QUERY);
  const view = useMemo(() => sampleQuery(query), [query]);
  const onQuery = useCallback((change: Partial<ReportQuery>) => setQuery((current) => ({ ...current, ...change })), []);

  const shareHref = previewHref(routes.share(SAMPLE_SHARE_TOKEN), preview);
  // a pretend link: sample mode never creates real ones
  const active = useRef(false);
  const share = useMemo<ShareApi>(() => {
    return {
      status: async () => (active.current ? { active: true, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), viewCount: 0, lastViewedAt: null } : { active: false }),
      create: async () => {
        active.current = true;
        return { url: `${window.location.origin}${shareHref}`, expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() };
      },
      stop: async () => {
        active.current = false;
      },
    };
  }, [shareHref]);

  const loadMessages = useCallback(
    async (): Promise<SupplierMessages> => ({
      period: { id: SAMPLE_ID, month: "2026-11", monthLabel: SAMPLE.month, status: "done", client: { id: "sample", name: SAMPLE.clientName, gstin: SAMPLE.gstin } },
      atRiskNow: SAMPLE.atRisk,
      resolvedCount: 0,
      suppliers: SAMPLE_SUPPLIERS,
    }),
    [],
  );

  return (
    <ReportView
      clientName={SAMPLE.clientName}
      monthLabel={SAMPLE.month}
      clientHref={previewHref(routes.dashboard, preview)}
      reportsHref={previewHref(routes.reports, preview)}
      filesHref={previewHref(routes.period(SAMPLE_ID), preview)}
      isSample
      finishedAt="2026-12-12T10:30:00.000Z"
      totals={SAMPLE_TOTALS}
      numbers={SAMPLE_NUMBERS}
      query={query}
      onQuery={onQuery}
      tabCounts={view.tabCounts}
      results={view.results}
      total={view.total}
      pageSize={SAMPLE_PAGE_SIZE}
      pages={view.pages}
      pdfHref={`${shareHref}${shareHref.includes("?") ? "&" : "?"}print=1`}
      previewHref={shareHref}
      share={share}
      onExcel={async () => toast.info("Excel download works on your own reports. Log in and match a month to try it.")}
      loadMessages={loadMessages}
    />
  );
};
