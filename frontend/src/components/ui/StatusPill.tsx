import { cn } from "@/lib/cn";

// The four results a bill can have after matching.
export type MatchStatus = "matched" | "mismatch" | "missing" | "onlyIn2b";

// Each status always has an icon AND a label, so it never relies on colour alone.
const STATUS_STYLES: Record<MatchStatus, { label: string; className: string }> = {
  matched: { label: "✓ Matched", className: "bg-ok-bg text-ok" },
  mismatch: { label: "! Mismatch", className: "bg-warn-bg text-warn" },
  missing: { label: "× Missing", className: "bg-bad-bg text-bad" },
  onlyIn2b: { label: "? Only in 2B", className: "bg-info-bg text-info" },
};

type StatusPillProps = {
  status: MatchStatus;
  label?: string; // override the default text, e.g. "× Missing in 2B"
  className?: string;
};

export function StatusPill({ status, label, className }: StatusPillProps) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        style.className,
        className,
      )}
    >
      {label ?? style.label}
    </span>
  );
}
