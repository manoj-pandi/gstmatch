import Link from "next/link";
import { buttonStyles } from "@/components/ui/Button";
import { HeroDemo } from "./HeroDemo";

// The top of the landing page: headline and buttons on the left,
// an animated sample reconciliation on the right.
export function Hero() {
  return (
    <div className="relative overflow-hidden">
      <BackgroundDecoration />

      <section className="relative mx-auto flex max-w-300 flex-wrap items-center gap-9 px-4 pt-10 pb-12 sm:gap-14 sm:px-6 sm:pt-20 sm:pb-18">
        <div className="min-w-0 flex-[1_1_460px] animate-fade-up">
          <p className="mb-4.5 inline-flex items-center gap-2 rounded-full bg-brand-tint px-3 py-1.5 text-[13px] font-semibold text-brand-hover">
            <span className="size-1.75 animate-pulse-dot rounded-full bg-brand" />
            For accountants and small businesses in India
          </p>

          <h1 className="heading text-[38px] leading-[1.04] font-bold sm:text-5xl lg:text-6xl">
            Every purchase bill,{" "}
            {/* a highlighter stroke grows under this word */}
            <span className="animate-underline bg-[linear-gradient(#C7D2FE,#C7D2FE)] bg-size-[0%_28%] bg-position-[0_88%] bg-no-repeat">
              matched
            </span>{" "}
            {/* keep "GSTR-2B" on one line instead of breaking at the hyphen */}
            to <span className="whitespace-nowrap">GSTR-2B.</span>
          </h1>

          <p className="mt-5.5 max-w-130 text-[19px] leading-relaxed text-muted">
            GSTMatch reads your bills with AI, matches them against GSTR-2B and explains every mismatch in
            plain words, so you know which credit is safe and which supplier to call.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className={buttonStyles("primary", "lg")}>
              Start free
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <Link href="/dashboard?sample=1" className={buttonStyles("secondary", "lg")}>
              Try with sample data
            </Link>
          </div>

          <p className="mt-5 text-sm text-subtle">
            Works with GSTR-2B JSON or Excel, and bills as PDF, photos, Excel or CSV. Try it with sample data, no
            files needed.
          </p>
        </div>

        <div className="relative min-w-0 flex-[1_1_460px] animate-fade-up [animation-delay:0.15s]">
          <HeroDemo />
        </div>
      </section>
    </div>
  );
}

// Soft blurred shapes and a dot grid behind the hero. Purely decorative.
function BackgroundDecoration() {
  const blob = "pointer-events-none absolute animate-drift rounded-full opacity-55 blur-[60px]";
  return (
    <div aria-hidden="true">
      <div className={`${blob} -top-20 -left-30 size-105 bg-brand-soft`} />
      <div className={`${blob} top-30 -right-15 size-90 bg-[#E0E7FF] [animation-delay:-5s]`} />
      <div className={`${blob} -bottom-30 left-[40%] size-65 bg-[#FDE7C2] opacity-40 [animation-delay:-9s]`} />
      <div className="absolute inset-0 bg-[radial-gradient(#D0D5DD_1px,transparent_1px)] mask-[radial-gradient(ellipse_at_50%_40%,#000_20%,transparent_70%)] bg-size-[24px_24px] opacity-60" />
    </div>
  );
}
