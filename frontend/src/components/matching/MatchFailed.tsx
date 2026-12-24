import Link from "next/link";
import { buttonStyles } from "@/components/ui/Button";
import type { MatchStep } from "@/lib/matching";

// When a matching run fails (GSTMatch-design/ProcessFailed.dc.html, the red
// "wrong file" card): what went wrong in plain words, and what to do next.
// The message comes from the server and is always safe to show.

type Props = {
  clientName: string;
  clientHref: string;
  monthLabel: string;
  message: string;
  attempts: number;
  steps: MatchStep[];
  filesHref: string;
  onRetry: () => void;
  retrying: boolean;
  retryError: string | null;
  canRetry: boolean;
};

export const MatchFailed = ({ clientName, clientHref, monthLabel, message, attempts, steps, filesHref, onRetry, retrying, retryError, canRetry }: Props) => {
  const stoppedAt = steps.find((step) => step.state === "failed");
  return (
    <>
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-subtle">
        <Link href={clientHref} className="text-brand hover:text-brand-hover">
          {clientName}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-semibold text-ink" aria-current="page">
          {monthLabel}
        </span>
      </nav>
      <h1 className="heading mt-2 text-2xl font-bold sm:text-[30px]">Matching didn’t finish</h1>

      <section role="alert" className="mt-6 animate-fade-up overflow-hidden rounded-[20px] border border-bad-line bg-white">
        <div className="flex items-start gap-4.5 bg-bad-bg p-5 sm:p-6">
          <span
            aria-hidden="true"
            className="inline-flex size-12 flex-none animate-pop-in items-center justify-center rounded-[14px] bg-[#FEE4E2] text-2xl font-extrabold text-[#D92D20]"
          >
            !
          </span>
          <div className="min-w-0">
            <h2 className="heading text-[19px] font-bold sm:text-[21px]">Something stopped the match</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{message}</p>
            <p className="mt-1.5 text-[13px] text-subtle">
              {stoppedAt ? `It stopped at “${stoppedAt.title}”. ` : ""}
              {attempts > 1 ? `We tried ${attempts} times.` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-6 p-5 sm:p-6">
          <div className="min-w-0 flex-[1_1_320px]">
            <p className="text-sm font-bold">What you can do</p>
            <ol className="mt-2.5 list-decimal pl-5 text-[15px] leading-[1.9] text-body">
              <li>Try again now. Most problems are a short connection drop.</li>
              <li>If it fails again, check the files on the upload page and upload them again.</li>
              <li>Your files and their rows are kept. Nothing was lost.</li>
            </ol>
          </div>
          <div className="flex flex-[0_1_300px] flex-col justify-center gap-2.5 max-sm:flex-auto max-sm:basis-full">
            {canRetry ? (
              <button type="button" onClick={onRetry} disabled={retrying} className={buttonStyles("primary", "md", "w-full")}>
                {retrying ? (
                  <>
                    <span className="size-3.5 animate-spin-fast rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                    Starting…
                  </>
                ) : (
                  "Try again now"
                )}
              </button>
            ) : (
              <p className="text-center text-sm text-subtle">The files changed: add the missing ones first.</p>
            )}
            <Link href={filesHref} className={buttonStyles("secondary", "md", "w-full")}>
              Back to the files
            </Link>
            {retryError && (
              <p role="alert" className="text-center text-[13px] font-semibold text-bad">
                {retryError}
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
};
