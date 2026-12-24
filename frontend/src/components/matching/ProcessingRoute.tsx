"use client";

import { useParams } from "next/navigation";
import { usePreview } from "@/hooks/usePreview";
import { SAMPLE_ID } from "@/lib/routes";
import { ProcessingPage } from "./ProcessingPage";
import { SampleProcessing } from "./SampleProcessing";

// The sample month (id "sample", or ?sample=1) never calls the API.
export const ProcessingRoute = () => {
  const { id } = useParams<{ id: string }>();
  const preview = usePreview();
  if (id === SAMPLE_ID || preview.isSample) return <SampleProcessing preview={preview} />;
  return <ProcessingPage key={id} periodId={id} />;
};
