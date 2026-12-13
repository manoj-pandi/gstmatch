import Link from "next/link";

// The last call to action: an indigo band with a slow shine moving across it.
export function FinalCta() {
  return (
    <section className="mx-auto max-w-300 px-4 pb-20 sm:px-6">
      <div className="flex animate-shine flex-wrap items-center justify-between gap-6 rounded-3xl bg-[linear-gradient(110deg,#4F46E5_30%,#6366F1_45%,#818CF8_50%,#6366F1_55%,#4F46E5_70%)] bg-size-[250%_100%] p-8 sm:p-12">
        <div className="min-w-0">
          <h2 className="heading text-[26px] font-bold text-white sm:text-[32px]">Run your first reconciliation in minutes.</h2>
          <p className="mt-2 text-[17px] text-[#E0E7FF]">Upload one month of bills, or try it with sample data first.</p>
        </div>
        <Link
          href="/signup"
          className="rounded-xl bg-white px-6 py-3.5 text-base font-bold text-brand-hover transition active:scale-[0.98] hover:shadow-[inset_0_0_0_999px_rgba(11,18,32,0.04)]"
        >
          Start free
        </Link>
      </div>
    </section>
  );
}
