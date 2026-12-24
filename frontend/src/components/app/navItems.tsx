import type { ReactNode } from "react";
import { previewHref, type Preview } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";

// The four places in the app. The sidebar (tablet/desktop) and the bottom
// tabs (phone) both read this list, so they can never disagree.
export type NavItem = {
  label: string; // sidebar text
  shortLabel: string; // bottom-tab text on phones
  icon: ReactNode; // the inside of a 24×24 stroke icon
  // where the item goes; in sample mode some items open the sample reconciliation
  path: (preview: Preview) => string;
  // which URLs count as "this item", so the item is highlighted on them
  matches: (pathname: string) => boolean;
};

export const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    shortLabel: "Home",
    path: () => routes.dashboard,
    matches: (pathname) => pathname === routes.dashboard,
    icon: (
      <>
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </>
    ),
  },
  {
    label: "New reconciliation",
    shortLabel: "Upload",
    path: () => routes.upload,
    // the upload page (/reconciliations/:id) and the processing page that follows it
    matches: (pathname) => /^\/reconciliations\/[^/]+(\/processing)?$/.test(pathname),
    icon: (
      <>
        <path d="M12 16V4M6 10l6-6 6 6" />
        <path d="M4 20h16" />
      </>
    ),
  },
  {
    label: "Review bills",
    shortLabel: "Review",
    path: (preview) => (preview.isSample ? routes.review(SAMPLE_ID) : routes.reviewHome),
    matches: (pathname) => pathname === routes.reviewHome || /^\/reconciliations\/[^/]+\/review$/.test(pathname),
    icon: (
      <>
        <path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" />
        <path d="M14 3v6h6M8 14l2.5 2.5L16 11" />
      </>
    ),
  },
  {
    label: "Reports",
    shortLabel: "Reports",
    path: () => routes.reports,
    // the list of months, and one month's report
    matches: (pathname) => pathname === routes.reports || /^\/reconciliations\/[^/]+\/report$/.test(pathname),
    icon: (
      <>
        <path d="M7 7h10M7 12h10M7 17h6" />
        <path d="M17 15l2 2 3-3" />
      </>
    ),
  },
];

// The full link for a nav item, keeping the current preview (?sample=1 etc.).
export function navHref(item: NavItem, preview: Preview) {
  return previewHref(item.path(preview), preview);
}

export function NavIcon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="flex-none"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
