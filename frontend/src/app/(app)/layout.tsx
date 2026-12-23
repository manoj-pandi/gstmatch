import { Suspense, type ReactNode } from "react";
import { BottomTabs, BottomTabsWithPreview } from "@/components/app/BottomTabs";
import { CurrentUserProvider } from "@/components/app/CurrentUser";
import { Sidebar, SidebarWithPreview } from "@/components/app/Sidebar";
import { ClientsProvider } from "@/components/clients/ClientsProvider";
import { DEFAULT_PREVIEW } from "@/lib/preview";

// The frame around every page inside the app (dashboard, upload, review,
// reports...). "(app)" is a route group: it shares this layout without adding
// "/app" to the URL.
//
//   phone:   top bar, page, bottom tabs (stacked)
//   tablet+: sidebar on the left, page on the right
//
// The sidebar and tabs read ?sample= and ?as= from the URL, which Next.js only
// allows inside <Suspense>. The fallback is the same component with the default
// preview and no highlighted item, so the server-rendered HTML already looks right.
//
// CurrentUserProvider loads the logged-in user once for everything inside;
// ClientsProvider adds their clients, the picked one and the Add client dialog.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <CurrentUserProvider>
      <ClientsProvider>
        <div className="flex min-h-screen flex-col bg-canvas sm:flex-row">
          <Suspense fallback={<Sidebar preview={DEFAULT_PREVIEW} pathname={null} />}>
            <SidebarWithPreview />
          </Suspense>

          <main className="min-w-0 flex-1 px-4 pt-4 pb-6 sm:px-6 sm:pt-5 sm:pb-10 lg:px-8 lg:pt-6">{children}</main>

          <Suspense fallback={<BottomTabs preview={DEFAULT_PREVIEW} pathname={null} />}>
            <BottomTabsWithPreview />
          </Suspense>
        </div>
      </ClientsProvider>
    </CurrentUserProvider>
  );
}
