"use client";

import { FileSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { usePreview } from "@/hooks/usePreview";
import { api, ApiError } from "@/lib/api";
import { previewHref } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { ReviewSkeleton } from "./ReviewPage";

// /review ("Review bills" in the sidebar): the picked client's latest month
// with bills to check, or a short note when there's nothing to review.

type MonthToReview = { periodId: string; month: string; monthLabel: string; waiting: number } | null;

export const ReviewHome = () => {
  const preview = usePreview();
  const router = useRouter();
  const { status: userStatus } = useCurrentUser();
  const { status, current } = useClients(!preview.isSample);
  const [answer, setAnswer] = useState<{ clientId: string; month: MonthToReview } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (preview.isSample) router.replace(previewHref(routes.review(SAMPLE_ID), preview));
  }, [preview, router]);

  const clientId = current?.id ?? null;
  useEffect(() => {
    if (preview.isSample || userStatus !== "in" || !clientId) return;
    let cancelled = false;
    api<{ month: MonthToReview }>(`/api/clients/${encodeURIComponent(clientId)}/review-month`)
      .then(({ month }) => {
        if (cancelled) return;
        if (month) router.replace(routes.review(month.periodId));
        else setAnswer({ clientId, month: null });
      })
      .catch((problem: unknown) => {
        if (cancelled) return;
        if (problem instanceof ApiError && problem.status === 401) goToLoginAfterSessionEnd();
        else setError(problem instanceof Error ? problem.message : "Couldn’t look for bills to review.");
      });
    return () => {
      cancelled = true;
    };
  }, [preview.isSample, userStatus, clientId, router]);

  if (preview.isSample) return <ReviewSkeleton />;
  if (error) {
    return (
      <div className="max-w-xl">
        <h1 className="heading text-2xl font-bold sm:text-[30px]">Review AI-read bills</h1>
        <div className="mt-6">
          <FormError message={error} />
        </div>
      </div>
    );
  }
  if (status === "ready" && !current) {
    return (
      <NotFoundState
        icon={FileSearch}
        title="Pick a client first"
        text="Bills are reviewed one client and month at a time. Add a client, or pick one in the sidebar."
        primaryAction={{ label: "Go to dashboard", href: routes.dashboard }}
      />
    );
  }
  if (answer && answer.clientId === clientId) {
    return (
      <NotFoundState
        icon={FileSearch}
        title={`No bills to review for ${current?.name ?? "this client"}`}
        text="When you upload PDF or photo bills, the AI reads them and the ones it isn’t sure about wait here for you."
        primaryAction={{ label: "Upload this month’s files", href: `${routes.upload}?client=${encodeURIComponent(clientId ?? "")}` }}
        secondaryAction={{ label: "Go to dashboard", href: routes.dashboard }}
      />
    );
  }
  return <ReviewSkeleton />;
};
