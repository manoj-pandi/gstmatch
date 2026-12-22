"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePreview } from "@/hooks/usePreview";
import { cn } from "@/lib/cn";
import { previewHref, type Preview } from "@/lib/preview";
import { PLACEHOLDER_USER, SAMPLE } from "@/lib/sample-data";
import { displayName, initialsOf as userInitials } from "@/lib/user";
import { useCurrentUser } from "./CurrentUser";
import { NAV_ITEMS, NavIcon, navHref } from "./navItems";

// One sidebar, three shapes (same breakpoints as the design):
//   phone   (< 640px)   a top bar: logo, current business, avatar. The menu moves to <BottomTabs>.
//   tablet  (sm:)       a 76px icon rail
//   desktop (lg:)       the full 248px sidebar with text
// Classes without a prefix are for phones; sm: and lg: change them for bigger screens.

// Reads the preview from the URL. Must be inside <Suspense> (see usePreview).
export function SidebarWithPreview() {
  return <Sidebar preview={usePreview()} />;
}

export function Sidebar({ preview }: { preview: Preview }) {
  const pathname = usePathname();
  const { user, logout } = useCurrentUser();
  const isAccountant = preview.role === "accountant";
  const userName = user ? displayName(user) : PLACEHOLDER_USER.name;

  // the business being worked on: the sample one, or a prompt to set one up
  const workspaceName = preview.isSample
    ? `${SAMPLE.clientName} · Demo`
    : isAccountant
      ? "Add your first client"
      : "Set up your business";
  const workspaceInitials = preview.isSample ? initialsOf(SAMPLE.clientName) : "+";
  const workspaceLabel = isAccountant ? "Client" : "Your business";

  return (
    <aside
      className={cn(
        // phone: top bar
        "sticky top-0 z-20 flex items-center gap-2.5 border-b border-line bg-white px-3.5 py-2.5",
        // tablet: icon rail, full height, stays put while the page scrolls
        "sm:h-screen sm:w-19 sm:flex-none sm:flex-col sm:gap-6 sm:border-r sm:border-b-0 sm:px-2.5 sm:py-4",
        // desktop: full sidebar
        "lg:w-62 lg:items-stretch lg:px-3.5 lg:py-5",
      )}
    >
      <Link href={previewHref("/dashboard", preview)} className="flex items-center gap-2.5 text-ink lg:px-2 lg:py-1">
        <svg width="30" height="30" viewBox="0 0 32 32" className="flex-none" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#4F46E5" />
          <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="heading hidden text-[19px] font-bold lg:inline">GSTMatch</span>
        <span className="sr-only lg:hidden">GSTMatch dashboard</span>
      </Link>

      {/* Which business. For accountants this becomes the client switcher in Module 2. */}
      <div
        aria-label={`${workspaceLabel}: ${workspaceName}`}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-canvas px-2.5 py-1.5",
          "sm:size-11 sm:flex-none sm:justify-center sm:p-0",
          "lg:h-auto lg:w-full lg:justify-start lg:px-3 lg:py-2.5",
        )}
      >
        <span className="hidden size-7.5 items-center justify-center rounded-lg bg-brand-tint text-xs font-bold text-brand-hover sm:inline-flex lg:hidden">
          {workspaceInitials}
        </span>
        <span className="min-w-0 flex-1 sm:hidden lg:block">
          <span className="block text-[11px] tracking-[0.08em] text-[#667085] uppercase">{workspaceLabel}</span>
          <span className="mt-0.5 block truncate text-sm font-semibold text-ink">{workspaceName}</span>
        </span>
        {isAccountant && (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#98A2B3" strokeWidth="2" className="flex-none sm:hidden lg:inline" aria-hidden="true">
            <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />
          </svg>
        )}
      </div>

      {/* the menu: hidden on phones, where <BottomTabs> takes over */}
      <nav aria-label="App" className="hidden flex-col gap-1 text-sm font-medium sm:flex">
        {NAV_ITEMS.map((item) => {
          const active = item.matches(pathname);
          return (
            <Link
              key={item.label}
              href={navHref(item, preview)}
              title={item.label} // tooltip on the tablet rail, where only the icon shows
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center justify-center gap-3 rounded-[10px] p-3 transition-colors lg:justify-start lg:px-3 lg:py-2.5",
                active ? "bg-brand-tint text-brand-hover" : "text-muted hover:bg-canvas hover:text-ink",
              )}
            >
              <NavIcon>{item.icon}</NavIcon>
              <span className="hidden lg:inline">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* who is logged in ("Guest" for visitors in sample mode) */}
      <div className="flex items-center gap-2.5 sm:mt-auto sm:flex-col sm:border-t sm:border-[#EEF0F3] sm:pt-3 lg:flex-row lg:p-3">
        <span
          title={user?.email}
          className="inline-flex size-8.5 flex-none items-center justify-center rounded-full bg-brand-tint text-[13px] font-bold text-brand-hover"
        >
          {user ? userInitials(userName) : PLACEHOLDER_USER.initials}
        </span>
        <div className="hidden min-w-0 flex-1 lg:block">
          <p className="truncate text-sm font-semibold text-ink">{userName}</p>
          <p className="text-xs text-[#667085]">{isAccountant ? "Accountant" : "Business owner"}</p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={() => void logout()}
            title="Log out"
            aria-label="Log out"
            className="inline-flex size-9 flex-none cursor-pointer items-center justify-center rounded-[10px] text-subtle transition-colors hover:bg-canvas hover:text-ink"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l5-5-5-5M15 12H3" />
            </svg>
          </button>
        ) : (
          <Link href="/login" className="hidden text-[13px] font-semibold text-brand hover:text-brand-hover lg:inline">
            Log in
          </Link>
        )}
      </div>
    </aside>
  );
}

// "Sri Murugan Hardware" -> "SM"
function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}
