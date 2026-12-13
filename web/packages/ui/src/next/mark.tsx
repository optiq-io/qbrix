// generated from asset/logo/svg/mark.svg; keep the geometry in sync there.
// the bowl is a circle of radius r; the stem is tangent to it at x = cx + r.

/** the bare letterform, in currentColor */
export function QbrixMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <g stroke="currentColor" strokeWidth={4} strokeLinecap="round">
        <circle cx="16" cy="12.75" r="8" />
        <path d="M24 4.75V27.25" />
      </g>
    </svg>
  );
}
