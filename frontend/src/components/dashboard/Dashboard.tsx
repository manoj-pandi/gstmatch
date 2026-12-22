"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonStyles } from "@/components/ui/Button";
import { usePreview } from "@/hooks/usePreview";
import { cn } from "@/lib/cn";
import { previewHref, type Preview } from "@/lib/preview";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { PLACEHOLDER_USER } from "@/lib/sample-data";
import { displayName } from "@/lib/user";
import type { Role } from "@/lib/schemas/auth";
import { EmptyState } from "./EmptyState";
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

  // Every switch on this page just changes the URL; the page re-renders from it.
  function showPreview(next: Preview) {
    router.replace(previewHref("/dashboard", next), { scroll: false });
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-subtle">Welcome, {user ? displayName(user) : PLACEHOLDER_USER.name}</p>
          <h1 className="heading mt-0.5 text-2xl font-bold sm:text-[30px]">Dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canSwitchRole && <RoleSwitch role={preview.role} onChange={(role) => showPreview({ ...preview, role })} />}
          <Link href={previewHref("/reconciliations/new", preview)} className={buttonStyles("primary", "md", "text-sm")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New reconciliation
          </Link>
        </div>
      </header>

      {preview.isSample ? (
        <SampleDashboard preview={preview} onExit={() => showPreview({ ...preview, isSample: false })} />
      ) : (
        <EmptyState
          preview={preview}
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
