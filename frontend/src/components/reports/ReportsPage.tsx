"use client";

import { FileBarChart } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button, buttonStyles } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError } from "@/lib/api";
import { uploadHref } from "@/lib/clients";
import { downloadExcel, fetchReportList, type ReportList, type ReportRow } from "@/lib/reports";
import { routes } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ReportsView } from "./ReportsView";

// /reports: every month of the picked client (an owner's own business).
// Switching client in the sidebar loads that client's months.

const hrefOf = (row: ReportRow) =>
  row.hasResults ? routes.report(row.id) : row.status === "matching" ? routes.processing(row.id) : routes.period(row.id);

const download = async (row: ReportRow) => {
  try {
    await downloadExcel(row.id);
    toast.success(`Excel for ${row.monthLabel} downloaded`);
    return true;
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : "Couldn’t make the Excel file.");
    return false;
  }
};

export const ReportsPage = () => {
  const { user, status: userStatus } = useCurrentUser();
  const clients = useClients(userStatus === "in");
  const current = clients.current;
  const [loaded, setLoaded] = useState<{ clientId: string; list: ReportList } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    fetchReportList(current.id)
      .then((list) => {
        if (cancelled) return;
        setLoaded({ clientId: current.id, list });
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) return goToLoginAfterSessionEnd();
        setError(cause instanceof Error ? cause.message : "Couldn’t load the reports.");
      });
    return () => {
      cancelled = true;
    };
  }, [current, attempt]);

  const isOwner = user?.role === "owner";
  if (clients.status === "ready" && !current) {
    return (
      <Empty
        title={isOwner ? "Add your business first" : "Add a client first"}
        text={isOwner ? "Reports are made for your business once you upload a month’s files." : "Each client gets one report per month. Add a client, then upload their files."}
        action={
          <Button onClick={() => clients.openAdd({ role: isOwner ? "owner" : "accountant" })}>{isOwner ? "Add your business" : "Add your first client"}</Button>
        }
      />
    );
  }
  if (error && !loaded) {
    return (
      <div className="max-w-xl">
        <h1 className="heading text-2xl font-bold sm:text-[30px]">Reports</h1>
        <div className="mt-6 flex flex-col gap-4">
          <FormError message={error} />
          <Button variant="secondary" className="self-start" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  // a different client was picked: show the skeleton until its months arrive
  if (!loaded || !current || loaded.clientId !== current.id) return <ReportsSkeleton />;

  if (loaded.list.months.length === 0) {
    return (
      <Empty
        title={`No months for ${loaded.list.client.name} yet`}
        text="Upload a month’s GSTR-2B and purchase bills, and its report shows up here once matching is done."
        action={
          <Link href={uploadHref(current.id)} className={buttonStyles("primary", "md", "text-sm")}>
            New reconciliation
          </Link>
        }
      />
    );
  }
  return <ReportsView list={loaded.list} newHref={uploadHref(current.id)} hrefOf={hrefOf} onDownload={download} />;
};

const Empty = ({ title, text, action }: { title: string; text: string; action: ReactNode }) => (
  <div className="flex min-h-[calc(100vh-12rem)] items-center justify-center py-8">
    <section className="w-full max-w-[460px] animate-fade-up rounded-2xl border border-line bg-white px-6 py-9 text-center sm:px-10">
      <span className="mx-auto flex size-[68px] animate-pop items-center justify-center rounded-full bg-brand-tint text-brand">
        <FileBarChart size={28} aria-hidden="true" />
      </span>
      <h1 className="heading mt-5 text-xl font-bold">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
      <div className="mt-6 flex justify-center">{action}</div>
    </section>
  </div>
);

const ReportsSkeleton = () => (
  <div aria-busy="true" aria-label="Loading reports">
    <Skeleton className="h-4 w-40" />
    <Skeleton className="mt-2 h-9 w-48" />
    <div className="mt-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-[104px] w-full" />
      ))}
    </div>
    <Skeleton className="mt-5 h-[320px] w-full" />
  </div>
);
