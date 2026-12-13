import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { buttonStyles } from "@/components/ui/Button";

const NAV_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#security", label: "Security" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-white/85">
      <div className="mx-auto flex max-w-300 items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-3.5">
        <Logo />

        {/* the section links are hidden on phones to keep the bar on one line */}
        <nav aria-label="Main" className="hidden gap-7 text-[15px] font-medium sm:flex">
          {NAV_LINKS.map((link) => (
            // plain <a> because these jump to a section on this same page
            <a key={link.href} href={link.href} className="text-[#3B4452] transition-colors hover:text-ink">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <Link href="/login" className={buttonStyles("ghost", "md", "px-3 sm:px-4")}>
            Log in
          </Link>
          <Link href="/signup" className={buttonStyles("primary", "md", "px-3 sm:px-4.5")}>
            Start free
          </Link>
        </div>
      </div>
    </header>
  );
}
