"use client";

import { usePreview } from "@/hooks/usePreview";
import { ReportsPage } from "./ReportsPage";
import { SampleReports } from "./SampleReports";

// Sample mode (?sample=1) never calls the API.
export const ReportsRoute = () => {
  const preview = usePreview();
  return preview.isSample ? <SampleReports preview={preview} /> : <ReportsPage />;
};
