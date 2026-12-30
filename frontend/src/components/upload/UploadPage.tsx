"use client";

import { CalendarSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { useClients } from "@/components/clients/ClientsProvider";
import { Button } from "@/components/ui/Button";
import { NotFoundState } from "@/components/ui/NotFoundState";
import { Skeleton } from "@/components/ui/Skeleton";
import { api, ApiError } from "@/lib/api";
import { startMatching } from "@/lib/matching";
import {
  checkBillFile,
  checkGstr2bFile,
  checkPurchaseFile,
  isPhotoOrPdf,
  MAX_PURCHASE_FILES,
  type MappingResult,
  type PeriodSummary,
  type SourceFile,
  type StagedFile,
} from "@/lib/periods";
import { routes } from "@/lib/routes";
import { keepGstr2bFor, takeGstr2bFor } from "@/lib/pendingUpload";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { uploadFile } from "@/lib/upload";
import { AiDemoDialog } from "./AiDemoDialog";
import { readMismatch } from "./Gstr2bAlert";
import { Gstr2bCard, type Gstr2bState } from "./Gstr2bCard";
import { MappingDialog } from "./MappingDialog";
import { MatchBanner } from "./MatchBanner";
import { type LocalUpload, PurchaseCard } from "./PurchaseCard";
import { ReadyCard } from "./ReadyCard";
import { TipCard, UploadFrame } from "./UploadLayout";

// /reconciliations/<id>: upload one client's GSTR-2B and purchase register for
// one month. Each file goes up on its own (with a progress bar); purchase
// files then ask "which column is which?" before their rows are saved.

const goToLogin = goToLoginAfterSessionEnd;

const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

const fetchPeriod = async (periodId: string) =>
  (await api<{ period: PeriodSummary }>(`/api/periods/${encodeURIComponent(periodId)}`)).period;

export const UploadPage = ({ periodId }: { periodId: string }) => {
  const { status: userStatus } = useCurrentUser();
  const [summary, setSummary] = useState<PeriodSummary | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);

  const showLoadError = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) return goToLogin();
    setLoadError({ status: error instanceof ApiError ? error.status : 0, message: messageOf(error, "Couldn’t load this month.") });
  }, []);

  // first load, once we know who is logged in
  useEffect(() => {
    if (userStatus !== "in") return;
    let cancelled = false;
    fetchPeriod(periodId)
      .then((period) => !cancelled && setSummary(period))
      .catch((error: unknown) => !cancelled && showLoadError(error));
    return () => {
      cancelled = true;
    };
  }, [userStatus, periodId, showLoadError]);

  // "Try again"
  const load = async () => {
    setLoadError(null);
    try {
      setSummary(await fetchPeriod(periodId));
    } catch (error) {
      showLoadError(error);
    }
  };

  // A missing month and someone else's month look the same (the API answers
  // 404 for both, and for an id that isn't an id at all).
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
  if (loadError) {
    return (
      <div className="max-w-xl">
        <h1 className="heading text-2xl font-bold sm:text-[30px]">Upload this month’s files</h1>
        <div className="mt-6 flex flex-col gap-4">
          <FormError message={loadError.message} />
          <Button variant="secondary" className="self-start" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!summary) return <UploadSkeleton />;
  return <UploadView summary={summary} setSummary={setSummary} />;
};

export const UploadSkeleton = () => (
  <div aria-busy="true" aria-label="Loading">
    <Skeleton className="h-4 w-56" />
    <Skeleton className="mt-3 h-8 w-80 max-w-full" />
    <Skeleton className="mt-6 h-7 w-96 max-w-full" />
    <div className="mt-6 flex flex-wrap items-start gap-5">
      <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-5">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
    </div>
  </div>
);

type ViewProps = {
  summary: PeriodSummary;
  setSummary: (update: PeriodSummary | ((prev: PeriodSummary | null) => PeriodSummary | null)) => void;
};

const UploadView = ({ summary, setSummary }: ViewProps) => {
  const clients = useClients(true);
  const router = useRouter();
  // the last GSTR-2B picked, so "Open … →" can carry it to the right month
  const lastGstr2b = useRef<File | null>(null);
  const [gstr2b, setGstr2b] = useState<Gstr2bState>({ uploading: null, error: null });
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [removing, setRemoving] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // the column dialog shows one staged file at a time; the rest wait in line
  const [mapping, setMapping] = useState<StagedFile | null>(null);
  const waiting = useRef<StagedFile[]>([]);
  const mappingOpen = useRef(false);
  const nextKey = useRef(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  // bills dropped before the demo-only confirmation, sent once it's ticked
  const [billsWaiting, setBillsWaiting] = useState<File[]>([]);

  // The sidebar should show the client this month belongs to (once, on arrival).
  const { pick, current, status: clientsStatus, refreshClients } = clients;
  const pickedOnce = useRef(false);
  useEffect(() => {
    if (pickedOnce.current || clientsStatus !== "ready") return;
    pickedOnce.current = true;
    if (current?.id !== summary.client.id) void pick(summary.client.id);
  }, [clientsStatus, current, pick, summary.client.id]);

  // The switcher's status pill follows this month: refresh the client list
  // when the files or the status change (not on arrival: it was just loaded).
  const fileKey = `${summary.status}|${summary.gstr2b?.file.id ?? ""}|${[...summary.purchases.files, ...summary.bills.files].map((file) => `${file.id}:${file.status}`).join(",")}`;
  const lastFileKey = useRef(fileKey);
  useEffect(() => {
    if (lastFileKey.current === fileKey) return;
    lastFileKey.current = fileKey;
    refreshClients();
  }, [fileKey, refreshClients]);

  const failed = (error: unknown, fallback: string) => {
    if (error instanceof ApiError && error.status === 401) goToLogin();
    return messageOf(error, fallback);
  };

  // ----- GSTR-2B -----
  const sendGstr2b = async (file: File) => {
    const problem = checkGstr2bFile(file);
    if (problem) {
      setGstr2b((prev) => ({ uploading: null, error: { name: file.name, message: problem, count: (prev.error?.count ?? 0) + 1 } }));
      return;
    }
    lastGstr2b.current = file;
    setGstr2b({ uploading: { name: file.name, progress: 0 }, error: null });
    try {
      const { period } = await uploadFile<{ period: PeriodSummary }>(`/api/periods/${summary.id}/gstr2b`, file, {
        onProgress: (progress) => setGstr2b((prev) => (prev.uploading ? { ...prev, uploading: { name: file.name, progress } } : prev)),
      });
      setSummary(period);
      setGstr2b({ uploading: null, error: null });
    } catch (error) {
      const message = failed(error, "Couldn’t upload the GSTR-2B. Please try again.");
      const mismatch = error instanceof ApiError ? readMismatch(error.details) : null;
      setGstr2b((prev) => ({ uploading: null, error: { name: file.name, message, mismatch, count: (prev.error?.count ?? 0) + 1 } }));
    }
  };

  // The 2B was for another client or month: open that month (creating it if
  // needed) and upload the same file there.
  const openElsewhere = async (clientId: string | null, month: string) => {
    const { period } = await api<{ period: PeriodSummary }>(`/api/clients/${clientId ?? summary.client.id}/periods`, {
      method: "POST",
      body: { month },
    });
    if (lastGstr2b.current) keepGstr2bFor(period.id, lastGstr2b.current);
    router.push(routes.period(period.id));
  };

  // A 2B carried here from another page by "Open … →" goes up on arrival.
  const sendGstr2bLatest = useRef(sendGstr2b);
  useEffect(() => {
    sendGstr2bLatest.current = sendGstr2b;
  });
  useEffect(() => {
    const file = takeGstr2bFor(summary.id);
    if (file) void sendGstr2bLatest.current(file);
  }, [summary.id]);

  // ----- purchase files -----
  const showMapping = (staged: StagedFile) => {
    if (mappingOpen.current) {
      if (!waiting.current.some((file) => file.file.id === staged.file.id)) waiting.current.push(staged);
      return;
    }
    mappingOpen.current = true;
    setMapping(staged);
  };

  const setUpload = (key: string, change: Partial<LocalUpload>) =>
    setUploads((list) => list.map((upload) => (upload.key === key ? { ...upload, ...change, errorCount: change.error ? (upload.errorCount ?? 0) + 1 : upload.errorCount } : upload)));

  const sendPurchase = async (file: File, key: string) => {
    try {
      const staged = await uploadFile<StagedFile>(`/api/periods/${summary.id}/purchase-files`, file, {
        onProgress: (progress) => setUpload(key, { progress }),
      });
      setUploads((list) => list.filter((upload) => upload.key !== key));
      setSummary((prev) => (prev ? { ...prev, purchases: { ...prev.purchases, files: [...prev.purchases.files, staged.file] } } : prev));
      showMapping(staged);
    } catch (error) {
      setUpload(key, { error: failed(error, "Couldn’t upload this file. Please try again.") });
    }
  };

  // ----- PDF and photo bills (Module 6, demo only) -----
  const sendBill = async (file: File, key: string) => {
    try {
      const { period } = await uploadFile<{ period: PeriodSummary }>(`/api/periods/${summary.id}/bills`, file, {
        onProgress: (progress) => setUpload(key, { progress }),
      });
      setUploads((list) => list.filter((upload) => upload.key !== key));
      setSummary(period);
    } catch (error) {
      setUpload(key, { error: failed(error, "Couldn’t upload this bill. Please try again.") });
    }
  };

  const addBills = (files: File[], acknowledged = summary.bills.ai.acknowledged) => {
    const { ai } = summary.bills;
    if (!acknowledged) {
      setBillsWaiting((list) => [...list, ...files]);
      return;
    }
    const room = ai.maxBills - summary.bills.files.length - uploads.filter((upload) => !upload.error && upload.key.startsWith("b")).length;
    const accepted = files.slice(0, Math.max(0, room));
    if (accepted.length < files.length) {
      setNotice(`A month can have up to ${ai.maxBills} bills to read with AI, so ${files.length - accepted.length} bill${files.length - accepted.length === 1 ? " wasn’t" : "s weren’t"} added.`);
    }
    for (const file of accepted) {
      const key = `b${nextKey.current++}`;
      const problem = checkBillFile(file);
      setUploads((list) => [...list, { key, name: file.name, progress: 0, error: problem ?? undefined, errorCount: problem ? 1 : 0 }]);
      if (!problem) void sendBill(file, key);
    }
  };

  // the demo is confirmed (stored on the user): send what was waiting
  const demoAgreed = () => {
    const files = billsWaiting;
    setBillsWaiting([]);
    setSummary((prev) => (prev ? { ...prev, bills: { ...prev.bills, ai: { ...prev.bills.ai, acknowledged: true } } } : prev));
    addBills(files, true);
  };

  // While the AI reads, ask again every 3 seconds (each ask gives up after 8).
  const reading = summary.bills.files.some((file) => file.status === "reading");
  useEffect(() => {
    if (!reading) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      timer = setTimeout(async () => {
        try {
          const { period } = await api<{ period: PeriodSummary }>(`/api/periods/${summary.id}`, { timeoutMs: 8000 });
          if (!cancelled) setSummary(period);
        } catch {
          // a slow or failed ask: try again next time
        }
        if (!cancelled) poll();
      }, 3000);
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [reading, summary.id, setSummary]);

  const addPurchaseFiles = (all: File[]) => {
    setNotice(null);
    // with AI reading on, PDFs and photos are bills for the AI; otherwise they
    // fall through to the purchase-file check and its "later update" message
    const bills = summary.bills.ai.enabled ? all.filter(isPhotoOrPdf) : [];
    const files = all.filter((file) => !bills.includes(file));
    if (bills.length) addBills(bills);
    if (!files.length) return;
    const room = MAX_PURCHASE_FILES - summary.purchases.files.length - uploads.filter((upload) => !upload.error).length;
    const accepted = files.slice(0, Math.max(0, room));
    if (accepted.length < files.length) {
      setNotice(`A month can have up to ${MAX_PURCHASE_FILES} purchase files, so ${files.length - accepted.length} file${files.length - accepted.length === 1 ? " wasn’t" : "s weren’t"} added.`);
    }
    for (const file of accepted) {
      const key = `u${nextKey.current++}`;
      const problem = checkPurchaseFile(file);
      setUploads((list) => [...list, { key, name: file.name, progress: 0, error: problem ?? undefined, errorCount: problem ? 1 : 0 }]);
      if (!problem) void sendPurchase(file, key);
    }
  };

  const openStaged = async (file: SourceFile) => {
    setNotice(null);
    try {
      showMapping(await api<StagedFile>(`/api/purchase-files/${file.id}`));
    } catch (error) {
      if (error instanceof ApiError && (error.status === 410 || error.status === 404)) {
        setSummary((prev) => (prev ? { ...prev, purchases: { ...prev.purchases, files: prev.purchases.files.filter((f) => f.id !== file.id) } } : prev));
      }
      setNotice(failed(error, "Couldn’t open this file. Please try again."));
    }
  };

  const closeMapping = () => {
    const next = waiting.current.shift() ?? null;
    mappingOpen.current = next !== null;
    setMapping(next);
  };

  const onSaved = (result: MappingResult) => setSummary(result.summary);

  const onExpired = (message: string) => {
    const expiredId = mapping?.file.id;
    setNotice(message);
    setSummary((prev) => (prev ? { ...prev, purchases: { ...prev.purchases, files: prev.purchases.files.filter((f) => f.id !== expiredId) } } : prev));
    closeMapping();
  };

  const remove = async (file: SourceFile) => {
    setNotice(null);
    setRemoving((ids) => [...ids, file.id]);
    try {
      const { period } = await api<{ period: PeriodSummary }>(`/api/source-files/${file.id}`, { method: "DELETE" });
      setSummary(period);
    } catch (error) {
      setNotice(failed(error, "Couldn’t remove the file. Please try again."));
    } finally {
      setRemoving((ids) => ids.filter((id) => id !== file.id));
    }
  };

  // ----- matching (Module 4) -----
  const start = async () => {
    setStartError(null);
    setStarting(true);
    try {
      await startMatching(summary.id);
      router.push(routes.processing(summary.id));
    } catch (error) {
      setStarting(false);
      setStartError(failed(error, "Couldn’t start matching. Please try again."));
      // the month may have changed meanwhile (another tab, say): show it as it is now
      if (error instanceof ApiError && error.status === 409) {
        api<{ period: PeriodSummary }>(`/api/periods/${summary.id}`)
          .then(({ period }) => setSummary(period))
          .catch(() => {});
      }
    }
  };

  // ----- what's left before matching -----
  const staged = summary.purchases.files.filter((file) => file.status === "staged");
  const missing: string[] = [];
  if (!summary.gstr2b) missing.push("Add this month’s GSTR-2B.");
  if (staged.length) missing.push(`Check the columns of ${staged.length} purchase file${staged.length === 1 ? "" : "s"}.`);
  else if (summary.purchases.rows === 0 && !summary.bills.files.some((file) => file.status === "saved")) {
    missing.push(summary.bills.ai.enabled ? "Add the purchase register (Excel or CSV) or bills." : "Add the purchase register (Excel or CSV).");
  }
  const billsReading = summary.bills.files.filter((file) => file.status === "reading").length;
  const billsToCheck = summary.bills.files.filter((file) => file.status === "review" || file.status === "unreadable").length;
  if (billsReading) missing.push(`Wait for the AI to read ${billsReading} bill${billsReading === 1 ? "" : "s"}.`);
  if (billsToCheck) missing.push(`Check ${billsToCheck} bill${billsToCheck === 1 ? "" : "s"} on the Review page.`);
  const uploadingCount = uploads.filter((upload) => !upload.error).length + (gstr2b.uploading ? 1 : 0);
  const locked = summary.status === "matching";

  return (
    <>
      <UploadFrame
        clientName={summary.client.name}
        clientHref={routes.dashboard}
        monthLabel={summary.monthLabel}
        main={
          <>
            <MatchBanner summary={summary} />
            <Gstr2bCard
              gstr2b={summary.gstr2b}
              state={gstr2b}
              onFile={(file) => void sendGstr2b(file)}
              onDismissError={() => setGstr2b((prev) => ({ ...prev, error: null }))}
              clientName={summary.client.name}
              onOpen={openElsewhere}
              disabled={locked || Boolean(gstr2b.uploading)}
            />
            <PurchaseCard
              files={summary.purchases.files}
              bills={summary.bills.files}
              aiEnabled={summary.bills.ai.enabled}
              reviewHref={routes.review(summary.id)}
              uploads={uploads}
              removing={removing}
              onFiles={addPurchaseFiles}
              onCheckColumns={(file) => void openStaged(file)}
              onRemove={(file) => void remove(file)}
              onDismiss={(key) => setUploads((list) => list.filter((upload) => upload.key !== key))}
              disabled={locked}
            />
            {notice && <FormError message={notice} />}
          </>
        }
        aside={
          <>
            <ReadyCard
              invoices={summary.gstr2b?.invoices ?? 0}
              aiBills={summary.bills.ai.enabled || summary.bills.files.length ? summary.bills.files.length : null}
              reviewHref={billsToCheck ? routes.review(summary.id) : undefined}
              reviewCount={billsToCheck}
              rows={summary.purchases.rows}
              warnings={summary.purchases.warnings}
              uploadingCount={uploadingCount}
              missing={missing}
              ready={summary.ready}
              onStart={() => void start()}
              starting={starting}
              startError={startError}
              runningHref={locked ? routes.processing(summary.id) : undefined}
              matchedAgain={Boolean(summary.match?.hasResults)}
            />
            <TipCard />
          </>
        }
      />
      <AiDemoDialog open={billsWaiting.length > 0} billCount={billsWaiting.length} onAgreed={demoAgreed} onClose={() => setBillsWaiting([])} />
      {mapping && <MappingDialog key={mapping.file.id} staged={mapping} onClose={closeMapping} onSaved={onSaved} onExpired={onExpired} />}
    </>
  );
};
