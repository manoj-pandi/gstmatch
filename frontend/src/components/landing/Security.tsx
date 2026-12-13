import type { ReactNode } from "react";

const POINTS: { text: string; icon: ReactNode }[] = [
  {
    text: "Separate access for accountants, business owners and view-only links",
    icon: (
      <>
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 018 0v4" />
      </>
    ),
  },
  {
    text: "Sign in with email or Google, sessions in secure cookies",
    icon: <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />,
  },
  {
    text: "Full audit log of every change",
    icon: <path d="M4 6h16M4 12h16M4 18h10" />,
  },
];

export function Security() {
  return (
    <section id="security" className="mx-auto flex max-w-300 flex-wrap items-center gap-10 px-4 py-14 sm:px-6 lg:py-20">
      <div className="min-w-0 flex-[1_1_380px]">
        <h2 className="heading text-[28px] font-bold sm:text-4xl">Your data stays yours.</h2>
        <p className="mt-3.5 text-[17px] leading-relaxed text-muted">
          Accountants only see their own clients. Business owners only see their own business. Shared links show one
          report and nothing else.
        </p>
      </div>
      <ul className="grid min-w-0 flex-[1_1_480px] gap-3">
        {POINTS.map((point) => (
          <li key={point.text} className="flex items-center gap-3 rounded-[14px] border border-line bg-white px-4.5 py-4 text-[15px]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#4F46E5" strokeWidth="2" className="flex-none" aria-hidden="true">
              {point.icon}
            </svg>
            {point.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
