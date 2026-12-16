import { useId } from "react";

// generated from asset/logo/svg/mark.svg; keep the geometry in sync there.
// the orb is a circle of radius 10.5; the stem stands against it at x = 24.
// the orb keeps its gradient on every ground (3.6:1 or more on white); the stem takes currentColor.

export function QbrixMark({ size = 24, className }: { size?: number; className?: string }) {
  const id = `qbrix-orb-${useId()}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={id} x1="0.33" y1="0.03" x2="0.67" y2="0.97">
          <stop offset="0" stopColor="#D9653A" />
          <stop offset="0.6" stopColor="#B46FA8" />
          <stop offset="1" stopColor="#7B5BD0" />
        </linearGradient>
      </defs>
      <circle cx="13.5" cy="13.5" r="10.5" fill={`url(#${id})`} />
      <path d="M26 3V29" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
    </svg>
  );
}
