import Link from "next/link";

// The GSTMatch tick mark and name. Links to the landing page.
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Link href="/" className="relative flex items-center gap-2.5 text-ink">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#4F46E5" />
        <path
          d="M9 16.5l4.5 4.5L23 11.5"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="heading text-xl font-bold">GSTMatch</span>
    </Link>
  );
}
