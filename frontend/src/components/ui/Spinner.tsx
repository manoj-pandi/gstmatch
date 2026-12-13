// A small spinning arc shown inside buttons while something loads.
export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="animate-spin-fast"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      aria-hidden="true"
    >
      <path d="M12 3a9 9 0 019 9" />
    </svg>
  );
}
