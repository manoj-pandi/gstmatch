import Link from "next/link";
import { cn } from "@/lib/cn";

// The "Log in | Sign up" switch at the top of the form.
// Each tab is a link to its own page (/login and /signup), so the URL always
// says which form is open and "Start free" can link straight to sign up.
export function AuthTabs({ active }: { active: "login" | "signup" }) {
  const tabs = [
    { key: "login", href: "/login", label: "Log in" },
    { key: "signup", href: "/signup", label: "Sign up" },
  ] as const;

  return (
    <nav aria-label="Account" className="grid grid-cols-2 rounded-xl bg-[#EAECF0] p-1">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            replace // switching tabs shouldn't fill up the browser's back history
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "rounded-[9px] p-2.5 text-center text-sm font-semibold transition-colors",
              isActive ? "bg-white text-ink shadow-sm" : "text-subtle hover:text-ink",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
