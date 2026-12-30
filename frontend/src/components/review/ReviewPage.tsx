"use client";

import { CalendarSearch } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { usePreview } from "@/hooks/usePreview";
import { api, ApiError } from "@/lib/api";
import { fetchReview, type ReviewView as ReviewData } from "@/lib/bills";
import { previewHref } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { toast } from "@/lib/toast";
import { SAMPLE_REVIEW, type ShownBill } from "./sampleReview";
import { type Typed, ReviewView } from "./ReviewView";

// /reconciliations/<id>/review: check the bills the AI read (Module 6).
// The sample month (id "sample", or ?sample=1) never calls the API.

export const ReviewRoute = () => {
  const { id } = useParams<{ id: string }>();
  const preview = usePreview();
  if (id === SAMPLE_ID || preview.isSample) return <SampleReview filesHref={previewHref(routes.period(SAMPLE_ID), preview)} />;
  return <ReviewPage key={id} periodId={id} />;
};

const SampleReview = ({ filesHref }: { filesHref: string }) => {
  const [view, setView] = useState(SAMPLE_REVIEW);
  // confirm and reject stay in the browser: the sample is made up
  const confirm = async (bill: ShownBill) => {
    setView((prev) => ({ ...prev, bills: prev.bills.map((item) => (item.id === bill.id ? { ...item, status: "saved", confirmed: true } : item)) }));
  };
  const reject = async (bill: ShownBill) => {
    setView((prev) => ({ ...prev, bills: prev.bills.filter((item) => item.id !== bill.id) }));
  };
  return <ReviewView view={view} isSample filesHref={filesHref} onConfirm={confirm} onReject={reject} />;
};

const ReviewPage = ({ periodId }: { periodId: string }) => {
  const { status: userStatus } = useCurrentUser();
  const { refreshClients } = useClients(true);
  const [view, setView] = useState<ReviewData | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);

  const showLoadError = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) return goToLoginAfterSessionEnd();
    setLoadError({ status: error instanceof ApiError ? error.status : 0, message: error instanceof Error ? error.message : "Couldn’t load the bills." });
  }, []);

  useEffect(() => {
    if (userStatus !== "in") return;
    let cancelled = false;
    fetchReview(periodId)
      .then((review) => !cancelled && setView(review))
      .catch((error: unknown) => !cancelled && showLoadError(error));
    return () => {
      cancelled = true;
    };
  }, [userStatus, periodId, showLoadError]);

  // while the AI is still reading a bill, ask again every 3 seconds
  const reading = view?.bills.some((bill) => bill.status === "reading") ?? false;
  useEffect(() => {
    if (!reading) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      timer = setTimeout(async () => {
        try {
          const review = (await api<{ review: ReviewData }>(`/api/periods/${encodeURIComponent(periodId)}/review`, { timeoutMs: 8000 })).review;
          if (!cancelled) setView(review);
        } catch {
          // slow or failed: try again next time
        }
        if (!cancelled) poll();
      }, 3000);
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [reading, periodId]);

  const failed = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) goToLoginAfterSessionEnd();
    throw error;
  };

  const confirm = async (bill: ShownBill, typed: Typed) => {
    try {
      const { review } = await api<{ review: ReviewData }>(`/api/bills/${bill.id}/confirm`, { method: "POST", body: { fields: typed } });
      setView(review);
      refreshClients();
    } catch (error) {
      failed(error);
    }
  };

  const reject = async (bill: ShownBill) => {
    try {
      const { review } = await api<{ review: ReviewData }>(`/api/bills/${bill.id}/reject`, { method: "POST" });
      setView(review);
      refreshClients();
      toast.info("Bill removed");
    } catch (error) {
      failed(error);
    }
  };

  if (loadError?.status === 404) {
    return (
      <NotFoundState
        icon={CalendarSearch}
        title="We couldn’t find this month"
        text="It may have been removed, or it belongs to another account. Check that you’re logged in with the right email."
        primaryAction={{ label: "Pick a client and month", href: routes.upload }}
        secondaryAction={{ label: "Go to dashboard", href: routes.dashboard }}
      />
    );
  }
  if (loadError) {
    return (
      <div className="max-w-xl">
        <h1 className="heading text-2xl font-bold sm:text-[30px]">Review AI-read bills</h1>
        <div className="mt-6 flex flex-col gap-4">
          <FormError message={loadError.message} />
          <Button variant="secondary" className="self-start" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!view) return <ReviewSkeleton />;
  return <ReviewView view={view} filesHref={routes.period(view.period.id)} onConfirm={confirm} onReject={reject} />;
};

export const ReviewSkeleton = () => (
  <div aria-busy="true" aria-label="Loading">
    <Skeleton className="h-4 w-56" />
    <Skeleton className="mt-3 h-8 w-72 max-w-full" />
    <div className="mt-6 flex flex-wrap items-start gap-5">
      <div className="flex w-full flex-col gap-2 lg:w-60">
        <Skeleton className="h-15 rounded-xl" />
        <Skeleton className="h-15 rounded-xl" />
      </div>
      <Skeleton className="h-[420px] min-w-0 flex-[2_1_380px] rounded-2xl" />
      <Skeleton className="h-[420px] min-w-0 flex-[1_1_300px] rounded-2xl" />
    </div>
  </div>
);
