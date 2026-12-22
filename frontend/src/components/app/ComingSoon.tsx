import Link from "next/link";
import { buttonStyles } from "@/components/ui/Button";

// A stand-in for app pages that aren't built yet, so links in the sidebar and
// dashboard land somewhere instead of a 404. Each stand-in page is replaced
// by the real page in its module (Modules 2, 3, 5 and 6, see docs/api-plan.md).
export function ComingSoon({ title, module }: { title: string; module: string }) {
  return (
    <>
      <h1 className="heading text-2xl font-bold sm:text-[30px]">{title}</h1>
      <section className="mt-6 max-w-xl animate-fade-up rounded-[20px] border border-line bg-white p-6 sm:p-8">
        <p className="inline-flex rounded-full bg-brand-tint px-3 py-1 text-[13px] font-semibold text-brand-hover">
          Coming soon · {module}
        </p>
        <p className="mt-4 text-base leading-relaxed text-subtle">
          This page isn’t built yet. It arrives in a later step of the build.
        </p>
        <Link href="/dashboard?sample=1" className={buttonStyles("secondary", "md", "mt-6")}>
          ← Back to the sample dashboard
        </Link>
      </section>
    </>
  );
}
