"use client";

import { useParams } from "next/navigation";
import { usePreview } from "@/hooks/usePreview";
import { SAMPLE_ID } from "@/lib/routes";
import { ReportPage } from "./ReportPage";
import { SampleReport } from "./SampleReport";

// The sample month (id "sample", or ?sample=1) never calls the API.
export const ReportRoute = () => {
  const { id } = useParams<{ id: string }>();
  const preview = usePreview();
  if (id === SAMPLE_ID || preview.isSample) return <SampleReport preview={preview} />;
  return <ReportPage key={id} periodId={id} />;
};
