import { cn } from "@/lib/cn";

// A grey placeholder with a light band sweeping across, shown while data loads.
// Size it with classes:  <Skeleton className="h-4 w-32" />
export const Skeleton = ({ className }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={cn(
      "block animate-skel rounded-[10px] bg-[linear-gradient(90deg,#EEF0F3_25%,#F6F7F9_50%,#EEF0F3_75%)] bg-size-[200%_100%]",
      className,
    )}
  />
);
