import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { buttonStyles } from "./Button";

// A friendly "not found" card for pages inside the app (a month, a client...).
// It says the same thing whether the thing doesn't exist or belongs to someone
// else, so ids can't be probed.
//
//   <NotFoundState icon={CalendarSearch} title="We couldn't find this month" text="…"
//     primaryAction={{ label: "Pick a client and month", href: routes.upload }}
//     secondaryAction={{ label: "Go to dashboard", href: routes.dashboard }} />

type Action = { label: string; href: string };

type Props = {
  icon: LucideIcon;
  title: string;
  text: string;
  primaryAction: Action;
  secondaryAction?: Action;
};

export const NotFoundState = ({ icon: Icon, title, text, primaryAction, secondaryAction }: Props) => (
  <div className="flex min-h-[calc(100vh-12rem)] items-center justify-center py-8 sm:min-h-[calc(100vh-8rem)]">
    <section
      aria-labelledby="not-found-title"
      className="w-full max-w-[460px] animate-fade-up rounded-2xl border border-line bg-white px-6 py-9 text-center shadow-[0_1px_2px_rgba(16,24,40,0.04),0_12px_32px_-16px_rgba(16,24,40,0.12)] sm:px-10 sm:py-11"
    >
      <span className="relative mx-auto flex size-[72px] animate-pop items-center justify-center rounded-full bg-brand-tint">
        <span aria-hidden="true" className="absolute inset-0 rounded-full ring-8 ring-brand-tint/50" />
        <Icon aria-hidden="true" className="size-8 text-brand" strokeWidth={1.75} />
      </span>
      <h1 id="not-found-title" className="heading mt-6 text-xl font-bold text-ink sm:text-2xl">
        {title}
      </h1>
      <p className="mx-auto mt-2.5 max-w-[360px] text-[15px] leading-relaxed text-muted">{text}</p>
      <div className="mt-7 flex flex-col items-center gap-3">
        <Link href={primaryAction.href} className={buttonStyles("primary", "md", "w-full sm:w-auto")}>
          {primaryAction.label}
        </Link>
        {secondaryAction && (
          <Link
            href={secondaryAction.href}
            className="rounded-md px-2 py-1 text-sm font-semibold text-brand hover:text-brand-hover focus-visible:outline-2 focus-visible:outline-brand"
          >
            {secondaryAction.label}
          </Link>
        )}
      </div>
    </section>
  </div>
);
