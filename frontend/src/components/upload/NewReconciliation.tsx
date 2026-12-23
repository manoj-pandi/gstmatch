"use client";

import { UserRoundSearch } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { usePreview } from "@/hooks/usePreview";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { monthChoices, monthLabel, type PeriodListItem, type PeriodStatus, type PeriodSummary, previousMonth } from "@/lib/periods";
import { routes } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { SampleUpload } from "./SampleUpload";

// /reconciliations/new?client=<id>: pick the client (accountants) and the month,
// then go to that month's Upload page. Opening a month twice opens the same one.
// Must be inside <Suspense> (it reads the URL).

const STATUS_TEXT: Record<PeriodStatus, { label: string; className: string }> = {
  draft: { label: "Collecting files", className: "bg-[#F2F4F7] text-[#475467]" },
  ready: { label: "Ready to match", className: "bg-brand-tint text-brand-hover" },
  matching: { label: "Matching", className: "bg-brand-tint text-brand-hover" },
  done: { label: "Report ready", className: "bg-ok-bg text-ok" },
  failed: { label: "Matching failed", className: "bg-bad-bg text-bad" },
};

export const NewReconciliation = () => {
  const preview = usePreview();
  const params = useSearchParams();
  if (preview.isSample) return <SampleUpload preview={preview} />;
  // a new ?client= starts the form over (e.g. "Pick a client and month" from the not-found card)
  return <PickMonth key={params.get("client") ?? ""} />;
};

const PickMonth = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { status: userStatus, user } = useCurrentUser();
  const clients = useClients(userStatus === "in");
  const isAccountant = user?.role !== "owner";

  const [clientId, setClientId] = useState<string | null>(params.get("client"));
  const months = monthChoices();
  const asked = params.get("month");
  const [month, setMonth] = useState(asked && months.includes(asked) ? asked : previousMonth());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // earlier months of one client; shown only while that client is chosen
  const [history, setHistory] = useState<{ clientId: string; periods: PeriodListItem[] } | null>(null);

  // the client from ?client= if it's one of theirs, else the picked one
  const chosen = clients.clients.find((client) => client.id === clientId) ?? clients.current;

  const chosenId = chosen?.id;
  useEffect(() => {
    if (!chosenId) return;
    let cancelled = false;
    api<{ periods: PeriodListItem[] }>(`/api/clients/${chosenId}/periods`)
      .then(({ periods }) => !cancelled && setHistory({ clientId: chosenId, periods }))
      .catch(() => !cancelled && setHistory({ clientId: chosenId, periods: [] }));
    return () => {
      cancelled = true;
    };
  }, [chosenId]);
  const earlier = history && history.clientId === chosenId ? history.periods : null;

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (!chosen) return;
    setSaving(true);
    setError(null);
    try {
      const { period } = await api<{ period: PeriodSummary }>(`/api/clients/${chosen.id}/periods`, { method: "POST", body: { month } });
      router.push(routes.processing(period.id));
    } catch (startError) {
      if (startError instanceof ApiError && startError.status === 401) {
        goToLoginAfterSessionEnd();
        return;
      }
      setError(startError instanceof Error ? startError.message : "Couldn’t open this month. Please try again.");
      setSaving(false);
    }
  };

  const loading = userStatus === "loading" || clients.status === "idle" || clients.status === "loading";

  // ?client= that isn't one of theirs: missing or someone else's look the same
  if (clients.status === "ready" && clientId && !clients.clients.some((client) => client.id === clientId)) {
    return (
      <NotFoundState
        icon={UserRoundSearch}
        title="We couldn’t find this client"
        text="It may have been removed, or it belongs to another account. Check that you’re logged in with the right email."
        primaryAction={{ label: "Pick a client and month", href: routes.upload }}
        secondaryAction={{ label: "Go to dashboard", href: routes.dashboard }}
      />
    );
  }

  return (
    <>
      <h1 className="heading text-2xl font-bold sm:text-[30px]">New reconciliation</h1>
      <p className="mt-2 max-w-xl text-[15px] text-muted">
        Pick the {isAccountant ? "client and the " : ""}month. GST returns are filed for the month that just ended, so that’s
        picked for you.
      </p>

      <div className="mt-6 flex max-w-3xl flex-wrap items-start gap-5">
        <section className="flex-[1_1_340px] animate-fade-up rounded-2xl border border-line bg-white p-5 sm:p-6">
          {loading ? (
            <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-11" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-11" />
              <Skeleton className="h-11 w-40" />
            </div>
          ) : clients.status === "error" ? (
            <div className="flex flex-col gap-3">
              <FormError message={clients.error ?? "Couldn’t load your clients."} />
              <Button variant="secondary" className="self-start" onClick={clients.retry}>
                Try again
              </Button>
            </div>
          ) : !chosen ? (
            <div>
              <p className="text-[15px] font-semibold">{isAccountant ? "Add a client first" : "Add your business first"}</p>
              <p className="mt-1 text-sm text-subtle">Each month’s files belong to one business, so we need its GSTIN.</p>
              <Button className="mt-4" onClick={() => clients.openAdd({ role: user?.role ?? "accountant" })}>
                {isAccountant ? "Add your first client" : "Add your business"}
              </Button>
            </div>
          ) : (
            <form onSubmit={start} className="flex flex-col gap-4">
              {isAccountant && clients.clients.length > 1 ? (
                <div>
                  <label htmlFor="pick-client" className="text-[13px] font-semibold">
                    Client
                  </label>
                  <select
                    id="pick-client"
                    value={chosen.id}
                    onChange={(event) => setClientId(event.target.value)}
                    className="mt-1 w-full cursor-pointer rounded-[10px] border border-line-input bg-white px-3 py-2.5 text-[15px] outline-none focus-visible:border-brand"
                  >
                    {clients.clients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.name} · {client.gstin}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <p className="text-[13px] font-semibold">{isAccountant ? "Client" : "Business"}</p>
                  <p className="mt-1 text-[15px] font-semibold">{chosen.name}</p>
                  <p className="font-mono text-[13px] text-subtle">{chosen.gstin}</p>
                </div>
              )}
              <div>
                <label htmlFor="pick-month" className="text-[13px] font-semibold">
                  Month
                </label>
                <select
                  id="pick-month"
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                  className="mt-1 w-full cursor-pointer rounded-[10px] border border-line-input bg-white px-3 py-2.5 text-[15px] outline-none focus-visible:border-brand"
                >
                  {months.map((option) => (
                    <option key={option} value={option}>
                      {monthLabel(option)}
                    </option>
                  ))}
                </select>
              </div>
              <FormError message={error ?? undefined} />
              <Button type="submit" size="lg" disabled={saving} className="self-start">
                {saving && <Spinner />}
                Continue to upload
              </Button>
            </form>
          )}
        </section>

        {chosen && (
          <section className="flex-[1_1_260px] animate-fade-up rounded-2xl border border-line bg-white p-5" style={{ animationDelay: "0.08s" }}>
            <h2 className="heading text-base font-semibold">Earlier months</h2>
            {earlier === null ? (
              <div className="mt-3 flex flex-col gap-2">
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
              </div>
            ) : earlier.length === 0 ? (
              <p className="mt-2 text-sm text-subtle">Nothing yet for {chosen.name}.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-1">
                {earlier.map((period) => (
                  <li key={period.id}>
                    <Link
                      href={routes.processing(period.id)}
                      className="flex items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 text-sm hover:bg-canvas"
                    >
                      <span className="font-semibold">{period.monthLabel}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_TEXT[period.status].className)}>
                        {STATUS_TEXT[period.status].label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  );
};
