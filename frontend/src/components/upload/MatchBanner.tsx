import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { PeriodSummary } from "@/lib/periods";
import { routes } from "@/lib/routes";

// A line above the upload cards about this month's matching: running, done,
// failed, or done but the files changed since (stale).

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

type Tone = "info" | "ok" | "warn" | "bad";

const TONES: Record<Tone, string> = {
  info: "border-brand-soft bg-brand-tint",
  ok: "border-ok-line bg-ok-bg",
  warn: "border-warn-line bg-warn-bg",
  bad: "border-bad-line bg-bad-bg",
};
const ICONS: Record<Tone, string> = {
  info: "bg-white text-brand",
  ok: "bg-white text-ok",
  warn: "bg-white text-[#B54708]",
  bad: "bg-white text-bad",
};

type Props = { summary: PeriodSummary };

export const MatchBanner = ({ summary }: Props) => {
  const { match, status, id } = summary;
  if (status === "matching") {
    return (
      <Banner tone="info" icon={<Loader2 size={18} className="animate-spin-fast" />} title="Matching is running for this month" text="The files can’t change until it finishes. It usually takes under a minute.">
        <Action href={routes.processing(id)} primary>
          See progress
        </Action>
      </Banner>
    );
  }
  if (!match) return null;
  if (match.stale && match.hasResults) {
    return (
      <Banner
        tone="warn"
        icon={<RefreshCw size={18} />}
        title="The files changed after the last match"
        text="The report is from before the change. Match again to bring it up to date."
      >
        <Action href={routes.report(id)}>Open the old report</Action>
      </Banner>
    );
  }
  if (status === "failed" || match.status === "failed") {
    return (
      <Banner tone="bad" icon={<AlertTriangle size={18} />} title="The last match didn’t finish" text={match.error ?? "Something went wrong while matching. Please try again."}>
        <Action href={routes.processing(id)}>See what happened</Action>
      </Banner>
    );
  }
  if (status === "done" && match.hasResults) {
    return (
      <Banner tone="ok" icon={<CheckCircle2 size={18} />} title={`Matched${match.finishedAt ? ` on ${when(match.finishedAt)}` : ""}`} text="The report is ready. Change a file and you can match again.">
        <Action href={routes.report(id)} primary>
          Open report →
        </Action>
      </Banner>
    );
  }
  return null;
};

const Banner = ({ tone, icon, title, text, children }: { tone: Tone; icon: React.ReactNode; title: string; text: string; children?: React.ReactNode }) => (
  <div role="status" className={cn("flex animate-fade-up flex-wrap items-center gap-3.5 rounded-2xl border p-4", TONES[tone])}>
    <span aria-hidden="true" className={cn("inline-flex size-9 flex-none items-center justify-center rounded-xl", ICONS[tone])}>
      {icon}
    </span>
    <div className="min-w-0 flex-[1_1_240px]">
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-0.5 text-sm text-muted">{text}</p>
    </div>
    {children && <div className="flex flex-wrap gap-2 max-sm:w-full">{children}</div>}
  </div>
);

const Action = ({ href, primary = false, children }: { href: string; primary?: boolean; children: React.ReactNode }) => (
  <Link
    href={href}
    className={cn(
      "rounded-[10px] px-3.5 py-2.25 text-center text-sm font-semibold transition active:scale-[0.98] max-sm:flex-1",
      primary ? "bg-brand text-white hover:brightness-90" : "border border-line-input bg-white text-ink hover:bg-canvas",
    )}
  >
    {children}
  </Link>
);
