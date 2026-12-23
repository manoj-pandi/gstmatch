"use client";

import { useParams } from "next/navigation";
import { usePreview } from "@/hooks/usePreview";
import { SAMPLE_ID } from "@/lib/routes";
import { SampleUpload } from "./SampleUpload";
import { UploadPage } from "./UploadPage";

// /reconciliations/<id>: the sample month (id "sample", or ?sample=1) never
// calls the API; any other id is a real period.
export const PeriodPage = () => {
  const { id } = useParams<{ id: string }>();
  const preview = usePreview();
  if (id === SAMPLE_ID || preview.isSample) return <SampleUpload preview={preview} />;
  // a new month is a fresh page (its own loading, sidebar pick and carried file)
  return <UploadPage key={id} periodId={id} />;
};
