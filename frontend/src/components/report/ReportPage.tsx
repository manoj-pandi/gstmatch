"use client";

import { CalendarSearch, Hourglass } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError } from "@/lib/api";
import {
  createShare,
  downloadExcel,
  fetchReport,
  fetchShare,
  fetchSupplierMessages,
  type ReportPage as ReportData,
  type ReportQuery,
  readReportQuery,
  reportQueryString,
  stopShare,
} from "@/lib/reports";
import { routes } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { ShareApi } from "./SharePopover";
import { ReportView } from "./ReportView";

// /reconciliations/<id>/report: the full Report (Module 5).
// Tab, search, sort, filters and page live in the URL, so a refresh or a copied
// link opens the same view. Rows come from the API 25 at a time.

export const ReportPage = ({ periodId }: { periodId: string }) => {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = useMemo(() => readReportQuery(new URLSearchParams(params.toString())), [params]);
  const key = reportQueryString(query);

  const { status: userStatus } = useCurrentUser();
  const [loaded, setLoaded] = useState<{ key: string; data: ReportData } | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (userStatus !== "in") return;
    let cancelled = false;
    fetchReport(periodId, query)
      .then((data) => {
        if (cancelled) return;
        setLoaded({ key: reportQueryString(query), data });
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) return goToLoginAfterSessionEnd();
        setError({ status: cause instanceof ApiError ? cause.status : 0, message: cause instanceof Error ? cause.message : "Couldn’t load the report." });
      });
    return () => {
      cancelled = true;
    };
  }, [userStatus, periodId, query, attempt]);

  const onQuery = useCallback(
    (change: Partial<ReportQuery>) => router.replace(`${pathname}${reportQueryString({ ...query, ...change })}`, { scroll: false }),
    [router, pathname, query],
  );

  const share = useMemo<ShareApi>(
    () => ({ status: () => fetchShare(periodId), create: () => createShare(periodId), stop: () => stopShare(periodId) }),
    [periodId],
  );
  const loadMessages = useCallback(() => fetchSupplierMessages(periodId), [periodId]);
  const onExcel = useCallback(async () => {
    try {
      await downloadExcel(periodId);
      toast.success("Excel file downloaded");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Couldn’t make the Excel file.");
    }
  }, [periodId]);

  // the sidebar shows this month's client
  const { pick, current, status: clientsStatus } = useClients(true);
  const pickedOnce = useRef(false);
  const clientId = loaded?.data.period.client.id;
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
  if (error && !loaded) {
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
  if (!loaded) return <ReportSkeleton />;

  const { data } = loaded;
  return (
    <>
      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <FormError message={error.message} />
          <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </Button>
        </div>
      )}
      <ReportView
        clientName={data.period.client.name}
        monthLabel={data.period.monthLabel}
        clientHref={routes.dashboard}
        reportsHref={routes.reports}
        filesHref={routes.period(periodId)}
        stale={data.stale}
        finishedAt={data.finishedAt}
        totals={data.totals}
        numbers={data.report}
        query={query}
        onQuery={onQuery}
        tabCounts={data.tabCounts}
        results={data.results}
        total={data.total}
        pageSize={data.pageSize}
        pages={data.pages}
        loading={loaded.key !== key}
        pdfHref={`${routes.clientView(periodId)}?print=1`}
        previewHref={routes.clientView(periodId)}
        share={share}
        onExcel={onExcel}
        loadMessages={loadMessages}
      />
    </>
  );
};

const ReportSkeleton = () => (
  <div aria-busy="true" aria-label="Loading the report">
    <Skeleton className="h-4 w-48" />
    <Skeleton className="mt-3 h-9 w-80 max-w-full" />
    <div className="mt-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-[104px] w-full" />
      ))}
    </div>
    <Skeleton className="mt-5 h-[420px] w-full" />
  </div>
);
