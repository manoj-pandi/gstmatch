"use client";

import { CalendarSearch } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button, buttonStyles } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { usePrefersReducedMotion } from "@/hooks/useLoopingClock";
import { ApiError } from "@/lib/api";
import { fetchMatchStatus, type MatchStatus, startMatching } from "@/lib/matching";
import { routes } from "@/lib/routes";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { MatchFailed } from "./MatchFailed";
import { ProcessingView, type ShownStep } from "./ProcessingView";
import { ResultsPreview } from "./ResultsPreview";

// /reconciliations/<id>/processing: follows a matching run. It polls every 2 s
// until the run is done or failed. Leaving the page is fine: the run carries
// on in the background.

const POLL_MS = 2_000;
// the engine is quick, so steps are shown one after another at this pace
const STEP_MS = 650;
const ORDER = ["reading", "checking", "matching", "writing", "done"];

const isRunning = (match: MatchStatus) => match.run?.status === "queued" || match.run?.status === "running";

// how many steps the server has finished: 0..5 (5 = all done)
const serverProgress = (match: MatchStatus) => {
  if (!match.run) return 0;
  if (match.run.status === "done") return ORDER.length;
  return Math.max(0, ORDER.indexOf(match.run.step));
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export const ProcessingPage = ({ periodId }: { periodId: string }) => {
  const { status: userStatus } = useCurrentUser();
  const [match, setMatch] = useState<MatchStatus | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  // steps shown as finished; catches up with the server one step at a time
  const [shown, setShown] = useState<number | null>(null);
  const reduceMotion = usePrefersReducedMotion();
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [pollKey, setPollKey] = useState(0);

  // poll until the run ends
  useEffect(() => {
    if (userStatus !== "in") return;
    let cancelled = false;
    const tick = async () => {
      try {
        const next = await fetchMatchStatus(periodId);
        if (cancelled) return;
        setMatch(next);
        setNotice(null);
        // arriving after it already finished: show it finished, no replay
        setShown((prev) => (prev === null ? (isRunning(next) ? 0 : serverProgress(next)) : prev));
        if (isRunning(next)) pollTimer.current = setTimeout(tick, POLL_MS);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) return goToLoginAfterSessionEnd();
        if (error instanceof ApiError && error.status === 404) {
          setLoadError({ status: 404, message: error.message });
          return;
        }
        // a dropped connection or a request that took over 8 s: keep trying
        setNotice("Reconnecting… Matching carries on in the background.");
        pollTimer.current = setTimeout(tick, POLL_MS);
      }
    };
    void tick();
    return () => {
      cancelled = true;
      clearTimeout(pollTimer.current);
    };
  }, [userStatus, periodId, pollKey]);

  // step the display forward towards what the server says
  const target = match ? serverProgress(match) : 0;
  useEffect(() => {
    if (shown === null || shown >= target) return;
    const timer = setTimeout(() => setShown((value) => Math.min(target, (value ?? 0) + 1)), reduceMotion ? 0 : STEP_MS);
    return () => clearTimeout(timer);
  }, [shown, target, reduceMotion]);

  // the sidebar shows this month's client
  const { pick, current, status: clientsStatus, refreshClients } = useClients(true);
  const pickedOnce = useRef(false);
  const clientId = match?.period.client.id;
  useEffect(() => {
    if (pickedOnce.current || clientsStatus !== "ready" || !clientId) return;
    pickedOnce.current = true;
    if (current?.id !== clientId) void pick(clientId);
  }, [clientsStatus, current, pick, clientId]);

  // the switcher's pill: "Matching" while it runs, then "Report ready" or "Failed"
  const runStatus = match?.run ? `${match.run.id}:${match.run.status}` : null;
  useEffect(() => {
    if (runStatus) refreshClients();
  }, [runStatus, refreshClients]);

  const tryAgain = useCallback(async () => {
    setRetryError(null);
    setRetrying(true);
    try {
      const next = await startMatching(periodId);
      setMatch(next);
      setShown(0);
      setPollKey((key) => key + 1);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return goToLoginAfterSessionEnd();
      setRetryError(error instanceof Error ? error.message : "Couldn’t start matching. Please try again.");
    } finally {
      setRetrying(false);
    }
  }, [periodId]);

  if (loadError?.status === 404) {
    return (
      <NotFoundState
        icon={CalendarSearch}
        title="We couldn’t find this month"
        text="It may have been removed, or it belongs to another account. Check that you’re logged in with the right email."
        primaryAction={{ label: "Pick a client and month", href: routes.upload }}
        secondaryAction={{ label: "Go to dashboard", href: routes.dashboard }}
      />
    );
  }
  if (!match || shown === null) return <ProcessingSkeleton notice={notice} />;

  const { period, run } = match;
  const breadcrumb = { clientName: period.client.name, clientHref: routes.dashboard, monthLabel: period.monthLabel };

  if (!run) {
    return (
      <div className="max-w-xl">
        <h1 className="heading text-2xl font-bold sm:text-[30px]">Matching hasn’t started</h1>
        <p className="mt-2 text-muted">Upload this month’s GSTR-2B and purchase register, then press Start matching.</p>
        <Link href={routes.period(period.id)} className={buttonStyles("primary", "md", "mt-6")}>
          Go to the files
        </Link>
      </div>
    );
  }

  if (run.status === "failed") {
    return (
      <MatchFailed
        {...breadcrumb}
        message={run.error ?? "Something went wrong while matching these files. Please try again."}
        attempts={run.attempts}
        steps={match.steps}
        filesHref={routes.period(period.id)}
        onRetry={() => void tryAgain()}
        retrying={retrying}
        retryError={retryError}
        canRetry={period.status !== "draft"}
      />
    );
  }

  const finished = shown >= ORDER.length;
  // local step states from `shown`; the AI step shows what the server says
  // (bills are read and checked before matching starts, so it's done or unused)
  let index = 0;
  const steps: ShownStep[] = match.steps.map((step) => {
    if (step.key === "ai" || step.state === "skipped") return step;
    const position = index++;
    const state = position < shown || (finished && position === ORDER.length - 1) ? "done" : position === shown ? "active" : "waiting";
    return { ...step, state };
  });
  const pct = finished ? 100 : Math.min(96, Math.round(((shown + 0.5) / ORDER.length) * 100));
  const totals = run.status === "done" ? match.totals : null;

  return (
    <ProcessingView
      {...breadcrumb}
      steps={steps}
      pct={pct}
      finished={finished}
      notice={notice}
      activity={match.activity.map((line) => ({ time: clock(line.at), message: line.message }))}
      done={
        totals && {
          atRisk: totals.atRisk,
          suppliersToContact: totals.suppliersToContact,
          matched: totals.counts.matched,
          billsCompared: totals.billsCompared,
          reportHref: routes.report(period.id),
          filesHref: routes.period(period.id),
        }
      }
      preview={totals && <ResultsPreview counts={totals.counts} />}
    />
  );
};

const ProcessingSkeleton = ({ notice }: { notice: string | null }) => (
  <div aria-busy="true" aria-label="Loading">
    <Skeleton className="h-4 w-56" />
    <Skeleton className="mt-3 h-8 w-80 max-w-full" />
    <div className="mt-6 flex flex-wrap items-start gap-5">
      <Skeleton className="h-[420px] min-w-0 flex-[2_1_520px] rounded-2xl" />
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
        <Skeleton className="h-48 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    </div>
    {notice && (
      <div className="mt-4 flex flex-col gap-3">
        <FormError message={notice} />
        <Button variant="secondary" className="self-start" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </div>
    )}
  </div>
);
