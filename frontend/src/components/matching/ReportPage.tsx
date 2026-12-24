"use client";

import { CalendarSearch, Hourglass } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { api, ApiError } from "@/lib/api";
import { type Bucket, fetchResults, type ResultsPage } from "@/lib/matching";
import type { PeriodSummary } from "@/lib/periods";
import { routes } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { ReportSummary } from "./ReportSummary";

// /reconciliations/<id>/report: the first version of the report (Module 4).

type Load = { period: PeriodSummary; page: ResultsPage };

export const ReportPage = ({ periodId }: { periodId: string }) => {
  const { status: userStatus } = useCurrentUser();
  const [data, setData] = useState<Load | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (userStatus !== "in") return;
    let cancelled = false;
    const load = async () => {
      try {
        const [{ period }, results] = await Promise.all([
          api<{ period: PeriodSummary }>(`/api/periods/${encodeURIComponent(periodId)}`),
          fetchResults(periodId, { bucket: bucket ?? undefined, page }),
        ]);
        if (cancelled) return;
        setData({ period, page: results });
        setError(null);
      } catch (cause) {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) return goToLoginAfterSessionEnd();
        setError({ status: cause instanceof ApiError ? cause.status : 0, message: cause instanceof Error ? cause.message : "Couldn’t load the report." });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userStatus, periodId, bucket, page, attempt]);

  // the sidebar shows this month's client
  const { pick, current, status: clientsStatus } = useClients(true);
  const pickedOnce = useRef(false);
  const clientId = data?.period.client.id;
  useEffect(() => {
    if (pickedOnce.current || clientsStatus !== "ready" || !clientId) return;
    pickedOnce.current = true;
    if (current?.id !== clientId) void pick(clientId);
  }, [clientsStatus, current, pick, clientId]);

  if (error?.status === 404) {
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
  if (error?.status === 409) {
    return (
      <NotFoundState
        icon={Hourglass}
        title="The report isn’t ready yet"
        text="Matching hasn’t finished for this month. Start it from the files page, or follow its progress."
        primaryAction={{ label: "See matching progress", href: routes.processing(periodId) }}
        secondaryAction={{ label: "Go to the files", href: routes.period(periodId) }}
      />
    );
  }
  if (error && !data) {
    return (
      <div className="max-w-xl">
        <h1 className="heading text-2xl font-bold sm:text-[30px]">Report</h1>
        <div className="mt-6 flex flex-col gap-4">
          <FormError message={error.message} />
          <Button variant="secondary" className="self-start" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!data) return <ReportSkeleton />;

  const { period, page: results } = data;
  const go = (next: number) => {
    setLoading(true);
    setPage(next);
  };

  return (
    <ReportSummary
      clientName={period.client.name}
      clientHref={routes.dashboard}
      monthLabel={period.monthLabel}
      totals={results.totals}
      stale={results.stale}
      finishedAt={results.finishedAt}
      filesHref={routes.period(period.id)}
      bucket={bucket}
      onBucket={(next) => {
        setLoading(true);
        setBucket(next);
        setPage(1);
      }}
      results={results.results}
      loading={loading}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5 text-sm text-subtle">
          <span className="tabular">
            {results.total === 0
              ? "No rows"
              : `${(results.page - 1) * results.pageSize + 1}–${Math.min(results.total, results.page * results.pageSize)} of ${results.total}`}
          </span>
          {results.pages > 1 && (
            <div className="flex gap-2">
              <Button variant="secondary" className="px-3 py-1.5 text-[13px]" disabled={results.page <= 1 || loading} onClick={() => go(results.page - 1)}>
                Previous
              </Button>
              <Button variant="secondary" className="px-3 py-1.5 text-[13px]" disabled={results.page >= results.pages || loading} onClick={() => go(results.page + 1)}>
                Next
              </Button>
            </div>
          )}
          {error && <span className="w-full text-bad">{error.message}</span>}
        </div>
      }
    />
  );
};

export const ReportSkeleton = () => (
  <div aria-busy="true" aria-label="Loading">
    <Skeleton className="h-4 w-56" />
    <Skeleton className="mt-3 h-8 w-64 max-w-full" />
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Skeleton className="h-32 rounded-2xl" />
      <Skeleton className="h-32 rounded-2xl" />
      <Skeleton className="h-32 rounded-2xl sm:col-span-2 lg:col-span-1" />
    </div>
    <Skeleton className="mt-6 h-96 rounded-2xl" />
  </div>
);
