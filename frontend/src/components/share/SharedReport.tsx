"use client";

import { LinkIcon } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { SAMPLE_CLIENT_VIEW } from "@/components/report/sampleData";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError } from "@/lib/api";
import { type ClientView as View, fetchSharedView } from "@/lib/reports";
import { SAMPLE_SHARE_TOKEN } from "@/lib/routes";
import { ClientView } from "./ClientView";

// /share/<token>: the public, view-only report. No login, no sidebar.
// /share/sample shows the made-up sample month without calling the API.

type State = { status: "loading" } | { status: "ready"; view: View } | { status: "gone" } | { status: "error"; message: string };

export const SharedReport = () => {
  const { token } = useParams<{ token: string }>();
  const params = useSearchParams();
  const autoPrint = params.get("print") === "1";
  const isSample = token === SAMPLE_SHARE_TOKEN;
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isSample) return;
    let cancelled = false;
    fetchSharedView(token)
      .then((view) => !cancelled && setState({ status: "ready", view }))
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 404) return setState({ status: "gone" });
        setState({ status: "error", message: cause instanceof Error ? cause.message : "Couldn’t open this report." });
      });
    return () => {
      cancelled = true;
    };
  }, [token, isSample, attempt]);

  if (isSample) return <ClientView view={SAMPLE_CLIENT_VIEW} isSample autoPrint={autoPrint} />;
  if (state.status === "ready") return <ClientView view={state.view} autoPrint={autoPrint} />;
  if (state.status === "gone") return <LinkGone />;
  if (state.status === "error") {
    return (
      <Centered>
        <h1 className="heading text-xl font-bold">Couldn’t open this report</h1>
        <div className="mt-4 flex flex-col gap-3">
          <FormError message={state.message} />
          <Button
            variant="secondary"
            className="self-center"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </Centered>
    );
  }
  return <SharedSkeleton />;
};

const Centered = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
    <section className="w-full max-w-[440px] animate-fade-up rounded-2xl border border-line bg-white px-6 py-9 text-center sm:px-10">{children}</section>
  </div>
);

// unknown, expired and stopped links all look the same
const LinkGone = () => (
  <Centered>
    <span className="mx-auto flex size-[68px] animate-pop items-center justify-center rounded-full bg-brand-tint text-brand">
      <LinkIcon size={28} aria-hidden="true" />
    </span>
    <h1 className="heading mt-5 text-xl font-bold">This link doesn’t work any more</h1>
    <p className="mt-2 text-sm leading-relaxed text-muted">
      Shared reports stop working after 30 days, or when the accountant stops sharing them. Ask your accountant to send you a new link.
    </p>
    <Link href="/" className="mt-6 inline-block text-sm font-semibold text-brand hover:text-brand-hover">
      What is GSTMatch?
    </Link>
  </Centered>
);

const SharedSkeleton = () => (
  <div className="min-h-screen bg-canvas" aria-busy="true" aria-label="Loading the report">
    <div className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-[1080px] items-center gap-3 px-4 py-3.5 sm:px-6">
        <Skeleton className="size-[30px]" />
        <Skeleton className="h-4 w-48" />
      </div>
    </div>
    <div className="mx-auto max-w-[1080px] px-4 pt-8 sm:px-6">
      <Skeleton className="h-4 w-56" />
      <Skeleton className="mt-3 h-48 w-full rounded-[22px]" />
      <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr]">
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    </div>
  </div>
);
