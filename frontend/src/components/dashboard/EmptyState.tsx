import Link from "next/link";
import { Button, buttonStyles } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { previewHref, type Preview } from "@/lib/preview";
import type { Role } from "@/lib/schemas/auth";

// What a brand-new user sees: no numbers at all, just how to get started.
// Accountants start by adding a client; owners go straight to uploading.
const CONTENT: Record<Role, { text: string; cta: string; ctaHref: string; firstStep: { title: string; text: string } }> = {
  accountant: {
    text: "Add a client, upload their GSTR-2B and purchase bills, and GSTMatch tells you which credit is safe and which supplier to call.",
    cta: "Add your first client",
    ctaHref: "/clients/new",
    firstStep: { title: "Add a client", text: "Business name and GSTIN. That’s all." },
  },
  owner: {
    text: "Upload this month’s GSTR-2B and your purchase bills, and GSTMatch tells you which credit is safe and which supplier to call.",
    cta: "Start your first reconciliation",
    ctaHref: "/reconciliations/new",
    firstStep: { title: "Add your GSTIN", text: "So we know whose bills these are." },
  },
};

const OTHER_STEPS = [
  {
    title: "Upload two things",
    text: "GSTR-2B (JSON or Excel from the GST portal) and your bills (PDF, photos, Excel or CSV).",
  },
  {
    title: "Get the report",
    text: "Download Excel or PDF, copy messages for suppliers, or share a view-only link.",
  },
];

// The main button, when the page knows better than the default link:
// open the Add dialog, go to a client's upload page, or wait (still loading).
export type EmptyStateAction = { label: string; onClick: () => void } | { label: string; href: string } | "loading";

type EmptyStateProps = {
  preview: Preview;
  onTrySample: () => void;
  action?: EmptyStateAction;
};

export function EmptyState({ preview, onTrySample, action }: EmptyStateProps) {
  const content = CONTENT[preview.role];
  const steps = [content.firstStep, ...OTHER_STEPS];
  const primary = buttonStyles("primary", "md", "px-4.5 py-3");

  return (
    <section className="mt-6 flex animate-fade-up flex-wrap items-center gap-6 rounded-[20px] border border-line bg-white p-5.5 sm:gap-10 sm:p-10">
      <div className="min-w-0 flex-[1_1_380px]">
        <span className="inline-flex size-13 items-center justify-center rounded-[14px] bg-brand-tint text-brand">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" />
            <path d="M14 3v6h6M8 14l2.5 2.5L16 11" />
          </svg>
        </span>
        <h2 className="heading mt-4.5 text-[26px] font-bold">No reconciliations yet</h2>
        <p className="mt-2.5 max-w-115 text-base leading-relaxed text-subtle">{content.text}</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          {action === "loading" ? (
            <Skeleton className="h-12 w-52 rounded-[10px]" />
          ) : action && "onClick" in action ? (
            <Button onClick={action.onClick} className="px-4.5 py-3">
              {action.label}
            </Button>
          ) : (
            <Link href={action ? action.href : previewHref(content.ctaHref, preview)} className={primary}>
              {action ? action.label : content.cta}
            </Link>
          )}
          <Button variant="secondary" onClick={onTrySample} className="px-4.5 py-3">
            Try with sample data
          </Button>
        </div>
        <p className="mt-3 text-[13px] text-[#667085]">
          Sample data fills the app with one made-up client so you can click through every step.
        </p>
      </div>

      <ol className="grid min-w-0 flex-[1_1_320px] gap-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex items-start gap-3.5 rounded-[14px] border border-[#EEF0F3] bg-[#F9FAFB] p-4">
            <span className="heading inline-flex size-7.5 flex-none items-center justify-center rounded-full bg-ink text-sm font-bold text-white">
              {index + 1}
            </span>
            <span>
              <strong className="block text-[15px]">{step.title}</strong>
              <span className="mt-0.5 block text-[13px] leading-normal text-subtle">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
