"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { Skeleton } from "@/components/ui/Skeleton";
import { usePreview } from "@/hooks/usePreview";
import { previewHref } from "@/lib/preview";
import { useClients } from "./ClientsProvider";

// /clients/new: the same Add dialog, over a dimmed placeholder of the
// dashboard (like GSTMatch-design/AddClient.dc.html). Closing it goes to the
// dashboard. Must be inside <Suspense> (it reads the URL).
export const AddClientPage = () => {
  const router = useRouter();
  const preview = usePreview();
  const { status } = useCurrentUser();
  const clients = useClients(!preview.isSample && status === "in");
  const opened = useRef(false);
  const { openAdd } = clients;

  // open once we know the role (an owner gets "Add your business")
  useEffect(() => {
    if (opened.current || status === "loading") return;
    opened.current = true;
    openAdd({
      role: preview.role,
      sample: preview.isSample,
      onClose: () => router.replace(previewHref("/dashboard", preview)),
    });
  }, [status, preview, openAdd, router]);

  return <AddClientBackdrop />;
};

// What shows behind the dialog (and while the page reads the URL).
export const AddClientBackdrop = () => (
  <div aria-hidden="true">
    <h1 className="heading text-2xl font-bold sm:text-[30px]">Dashboard</h1>
    <div className="mt-6 flex flex-col gap-4">
      <Skeleton className="h-10 w-65" />
      <Skeleton className="h-45" />
      <div className="flex gap-4">
        <Skeleton className="h-55 flex-2" />
        <Skeleton className="h-55 flex-1" />
      </div>
    </div>
  </div>
);
