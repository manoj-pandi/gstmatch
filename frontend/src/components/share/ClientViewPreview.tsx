"use client";

import { ArrowLeft, CalendarSearch, Hourglass } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { SAMPLE_CLIENT_VIEW } from "@/components/report/sampleData";
import { Button } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError } from "@/lib/api";
import { type ClientView as View, fetchClientView } from "@/lib/reports";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { ClientView } from "./ClientView";

// /reconciliations/<id>/client-view: the accountant's "Preview what they see",
// and Download PDF (?print=1). Needs a login; shows the owner's page exactly.

type State = { status: "loading" } | { status: "ready"; view: View } | { status: "error"; code: number; message: string };

export const ClientViewPreview = () => {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const autoPrint = params.get("print") === "1";
  const isSample = id === SAMPLE_ID || params.get("sample") === "1";
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isSample) return;
    let cancelled = false;
    fetchClientView(id)
      .then((view) => !cancelled && setState({ status: "ready", view }))
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) return goToLoginAfterSessionEnd();
        setState({ status: "error", code: cause instanceof ApiError ? cause.status : 0, message: cause instanceof Error ? cause.message : "Couldn’t load the report." });
      });
    return () => {
      cancelled = true;
    };
  }, [id, isSample, attempt]);

  const reportHref = isSample ? `${routes.report(SAMPLE_ID)}?sample=1` : routes.report(id);
  const banner = (
    <div className="border-b border-brand-soft bg-brand-tint">
      <div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm sm:px-6">
        <span className="text-brand-hover">
          <strong>Preview.</strong> This is what the business owner sees on the shared link.
        </span>
        <Link href={reportHref} className="inline-flex items-center gap-1.5 font-semibold text-brand hover:text-brand-hover">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to the report
        </Link>
      </div>
    </div>
  );

  // the print view never shows the preview banner
  const shownBanner = autoPrint ? undefined : banner;
  if (isSample) return <ClientView view={SAMPLE_CLIENT_VIEW} isSample banner={shownBanner} autoPrint={autoPrint} />;
  if (state.status === "ready") return <ClientView view={state.view} banner={shownBanner} autoPrint={autoPrint} />;
  if (state.status === "error") {
    return (
      <div className="min-h-screen bg-canvas px-4">
        {state.code === 404 ? (
          <NotFoundState
            icon={CalendarSearch}
            title="We couldn’t find this month"
            text="It may have been removed, or it belongs to another account. Check that you’re logged in with the right email."
            primaryAction={{ label: "Go to Reports", href: routes.reports }}
            secondaryAction={{ label: "Go to dashboard", href: routes.dashboard }}
          />
        ) : state.code === 409 ? (
          <NotFoundState
            icon={Hourglass}
            title="The report isn’t ready yet"
            text="Matching hasn’t finished for this month, so there’s nothing to show the business owner yet."
            primaryAction={{ label: "See matching progress", href: routes.processing(id) }}
            secondaryAction={{ label: "Go to the files", href: routes.period(id) }}
          />
        ) : (
          <div className="mx-auto flex max-w-md flex-col gap-4 py-16">
            <FormError message={state.message} />
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => {
                setState({ status: "loading" });
                setAttempt((value) => value + 1);
              }}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-canvas" aria-busy="true" aria-label="Loading the report">
      {banner}
      <div className="mx-auto max-w-[1080px] px-4 pt-8 sm:px-6">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="mt-3 h-48 w-full rounded-[22px]" />
        <Skeleton className="mt-5 h-72 w-full" />
      </div>
    </div>
  );
};
