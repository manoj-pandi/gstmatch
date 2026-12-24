import { StatusPill } from "@/components/ui/StatusPill";
import { BUCKET_LABELS, BUCKET_PILL, type Bucket } from "@/lib/matching";

// The Processing page's "Report preview" once matching is done: one line per bucket.
const ORDER: Bucket[] = ["matched", "mismatch", "missing_in_2b", "only_in_2b"];

export const ResultsPreview = ({ counts }: { counts: Record<Bucket, number> }) => {
  const most = Math.max(1, ...ORDER.map((bucket) => counts[bucket]));
  return (
    <ul className="flex flex-col gap-3">
      {ORDER.map((bucket, index) => (
        <li key={bucket} className="flex animate-fade-up items-center gap-2.5" style={{ animationDelay: `${index * 0.06}s` }}>
          <StatusPill status={BUCKET_PILL[bucket]} label={BUCKET_LABELS[bucket]} className="w-[112px] justify-center" />
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#EEF0F3]" aria-hidden="true">
            <span className="block h-full animate-grow-x rounded-full bg-brand-soft" style={{ width: `${(counts[bucket] / most) * 100}%`, transformOrigin: "left" }} />
          </span>
          <span className="tabular w-8 text-right text-sm font-semibold">{counts[bucket]}</span>
        </li>
      ))}
    </ul>
  );
};
