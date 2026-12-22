import type { ReactNode } from "react";
import Link from "next/link";
import { LiveMatchDemo } from "@/components/auth/LiveMatchDemo";
import { Logo } from "@/components/ui/Logo";

// Shared frame for /login, /signup, /forgot-password and /reset-password
// (the "(auth)" folder name is a route
// group: it groups pages without adding "/auth" to the URL).
//
// Desktop: live demo on the left, form on the right.
// Tablet and phone: form first, demo underneath.
// Because this layout stays mounted when switching tabs, the demo keeps playing.
//
// On laptop screens (the `short:` classes, see globals.css) the spacing gets
// tighter so both columns fit without scrolling.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:flex-row">
      <section className="relative order-2 flex min-w-0 flex-col gap-7 overflow-hidden border-t border-line bg-[linear-gradient(160deg,#EEF2FF,#F6F7F9_65%)] px-4 py-6 sm:p-8 lg:order-1 lg:flex-[1.1] lg:border-t-0 lg:border-r lg:px-12 lg:py-11 short:gap-4 short:py-6">
        {/* soft glows in the corners */}
        <div aria-hidden="true" className="pointer-events-none absolute -top-30 -left-35 size-105 animate-drift rounded-full bg-[rgba(165,180,252,0.55)] blur-[70px]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-25 -bottom-20 size-80 animate-drift rounded-full bg-[rgba(224,231,255,0.9)] blur-[70px] [animation-delay:-6s]" />

        <Logo size={30} />
        <div className="relative">
          <p className="heading text-[30px] leading-[1.1] font-bold sm:text-[40px] short:text-[32px]">
            Find the tax credit you’re <br className="hidden sm:inline" />
            about to lose.
          </p>
          <p className="mt-3 text-[17px] text-muted short:mt-1.5 short:text-base">
            Watch GSTMatch check a month of bills, live.
          </p>
        </div>

        <LiveMatchDemo />

        <Link
          href="/dashboard?sample=1"
          className="relative inline-flex items-center gap-2 self-start rounded-full border border-brand-soft bg-white px-4 py-2.75 text-sm font-semibold text-brand-hover hover:bg-brand-tint"
        >
          Not ready to sign up? Try it with sample data →
        </Link>
      </section>

      <section className="order-1 flex min-w-0 items-center justify-center bg-white px-4 py-8 sm:px-6 sm:py-12 lg:order-2 lg:flex-1 short:py-6">
        <div className="w-full max-w-100 animate-fade-up">
          {children}
          <p className="mt-4.5 text-[13px] text-subtle short:mt-3">Free to use. No card needed.</p>
        </div>
      </section>
    </div>
  );
}
