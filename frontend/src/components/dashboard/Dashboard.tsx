"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonStyles } from "@/components/ui/Button";
import { usePreview } from "@/hooks/usePreview";
import { cn } from "@/lib/cn";
import { previewHref, type Preview } from "@/lib/preview";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { FormError } from "@/components/auth/FormError";
import { Skeleton } from "@/components/ui/Skeleton";
import { previousMonthName, uploadHref } from "@/lib/clients";
import { PLACEHOLDER_USER } from "@/lib/sample-data";
import { displayName } from "@/lib/user";
import type { Role } from "@/lib/schemas/auth";
import { EmptyState, type EmptyStateAction } from "./EmptyState";
import { SampleDashboard } from "./SampleDashboard";

// Reads the preview from the URL. Must be inside <Suspense> (see usePreview).
export function DashboardWithPreview() {
  return <Dashboard preview={usePreview()} />;
}

// The dashboard page: a header, then either the empty state or the sample data.
export function Dashboard({ preview }: { preview: Preview }) {
  const router = useRouter();
  const { user } = useCurrentUser();
  // a logged-in user's role is fixed by their account; the switch is for previewing
  const canSwitchRole = !user || preview.isSample;

  // real clients only outside sample mode (sample mode never calls the clients API)
  const live = !preview.isSample && user !== null;
  const clients = useClients(live);
  const loadingClients = live && (clients.status === "idle" || clients.status === "loading");
  const current = live ? clients.current : null;
  const isAccountant = preview.role === "accountant";

  // the empty state's main button follows what the user has so far
  let action: EmptyStateAction | undefined;
  if (loadingClients) action = "loading";
  else if (live && clients.status === "ready" && !current) {
    action = { label: isAccountant ? "Add your first client" : "Add your business", onClick: () => clients.openAdd({ role: preview.role }) };
  } else if (current) {
    action = { label: isAccountant ? `Upload ${previousMonthName()}’s files` : "Start your first reconciliation", href: uploadHref(current.id) };
  }

  // Every switch on this page just changes the URL; the page re-renders from it.
  function showPreview(next: Preview) {
    router.replace(previewHref("/dashboard", next), { scroll: false });
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          {loadingClients ? (
            <>
              <p className="text-sm text-subtle">Welcome, {user ? displayName(user) : PLACEHOLDER_USER.name}</p>
              <h1 className="sr-only">Dashboard</h1>
              <Skeleton className="mt-1.5 h-8 w-64 max-w-full" />
            </>
          ) : current ? (
            <>
              <p className="text-sm text-subtle">{isAccountant ? "Picked client" : "Your business"}</p>
              {/* keyed, so the name slides in again after each switch */}
              <h1 key={current.id} className="heading mt-0.5 animate-fade-up text-2xl font-bold break-words sm:text-[30px]">
                {current.name}
              </h1>
            </>
          ) : (
            <>
              <p className="text-sm text-subtle">Welcome, {user ? displayName(user) : PLACEHOLDER_USER.name}</p>
              <h1 className="heading mt-0.5 text-2xl font-bold sm:text-[30px]">Dashboard</h1>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canSwitchRole && <RoleSwitch role={preview.role} onChange={(role) => showPreview({ ...preview, role })} />}
          <Link
            href={current ? uploadHref(current.id) : previewHref("/reconciliations/new", preview)}
            className={buttonStyles("primary", "md", "text-sm")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New reconciliation
          </Link>
        </div>
      </header>

      {live && clients.status === "error" && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <FormError message={clients.error ?? "Couldn’t load your clients."} />
          <button type="button" onClick={clients.retry} className={buttonStyles("secondary", "md", "px-3.5 py-2 text-sm")}>
            Try again
          </button>
        </div>
      )}

      {preview.isSample ? (
        <SampleDashboard preview={preview} onExit={() => showPreview({ ...preview, isSample: false })} />
      ) : (
        <EmptyState
          preview={preview}
          action={action}
          onTrySample={() => router.push(previewHref("/dashboard", { ...preview, isSample: true }))}
        />
      )}
    </>
  );
}

// Shown for a moment while the browser reads ?sample= from the URL.
// A neutral grey placeholder, so a sample visitor never sees the empty state
// (and a new user never sees sample numbers) before the real content appears.
export function DashboardLoading() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <p className="text-sm text-subtle">Welcome, {PLACEHOLDER_USER.name}</p>
      <h1 className="heading mt-0.5 text-2xl font-bold sm:text-[30px]">Dashboard</h1>
      <div className="mt-6 h-72 animate-pulse rounded-[20px] bg-[#EEF0F3]" />
    </div>
  );
}

// "Accountant | Business owner" switch. Visitors haven't told us who they are
// yet, so they can preview both. A logged-in user's own role decides instead.
function RoleSwitch({ role, onChange }: { role: Role; onChange: (role: Role) => void }) {
  const options: { value: Role; label: string }[] = [
    { value: "accountant", label: "Accountant" },
    { value: "owner", label: "Business owner" },
  ];

  return (
    <div role="group" aria-label="Preview as" className="flex rounded-[10px] bg-[#EEF0F3] p-1 text-[13px] font-semibold">
      {options.map((option) => {
        const selected = option.value === role;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={selected}
            className={cn(
              "cursor-pointer rounded-[7px] px-3 py-1.75 transition-colors",
              selected ? "bg-white text-ink shadow-sm" : "text-subtle hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
