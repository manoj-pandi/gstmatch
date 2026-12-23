"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePreview } from "@/hooks/usePreview";
import { cn } from "@/lib/cn";
import type { Preview } from "@/lib/preview";
import { NAV_ITEMS, NavIcon, navHref } from "./navItems";

// Phones only: the app menu as four tabs fixed to the bottom of the screen.
// From 640px up the sidebar shows the menu instead, so this hides (sm:hidden).

// Reads the preview from the URL. Must be inside <Suspense> (see usePreview).
export function BottomTabsWithPreview() {
  return <BottomTabs preview={usePreview()} pathname={usePathname()} />;
}

// pathname is null in the prerendered placeholder (see Sidebar.tsx).
export function BottomTabs({ preview, pathname }: { preview: Preview; pathname: string | null }) {
  return (
    <nav aria-label="App" className="sticky bottom-0 z-20 grid grid-cols-4 border-t border-line bg-white px-1.5 pt-1 pb-2 sm:hidden">
      {NAV_ITEMS.map((item) => {
        const active = pathname !== null && item.matches(pathname);
        return (
          <Link
            key={item.label}
            href={navHref(item, preview)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.75 text-[11px] font-semibold",
              active ? "text-brand" : "text-[#667085]",
            )}
          >
            <NavIcon size={22}>{item.icon}</NavIcon>
            {item.shortLabel}
          </Link>
        );
      })}
    </nav>
  );
}
