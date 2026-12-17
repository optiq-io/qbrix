import { useId } from "react";
import { cn } from "../lib/utils";

/** breathing while what the page shows is learning; resting, still and dimmed, while it is paused or a draft */
export type OrbState = "breathing" | "resting";

// the mark's orb without its stem (asset/logo/svg/mark-lit.svg): a circle of radius 10.5 at 13.5 in a box of 32,
// so an orb lines up with the mark at any size.
export function QbrixOrb({ size, state = "breathing", className }: { size: number; state?: OrbState; className?: string }) {
  const id = useId();
  const body = `qbrix-orb-body-${id}`;
  const shine = `qbrix-orb-shine-${id}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0 overflow-visible", state === "resting" && "opacity-45", className)}
    >
      <defs>
        <linearGradient id={body} x1="0.33" y1="0.03" x2="0.67" y2="0.97">
          <stop offset="0" style={{ stopColor: "var(--n-orb-1)" }} />
          <stop offset="0.45" style={{ stopColor: "var(--n-orb-2)" }} />
          <stop offset="1" style={{ stopColor: "var(--n-orb-3)" }} />
        </linearGradient>
        <radialGradient id={shine} cx="0.35" cy="0.3" r="0.45">
          <stop offset="0" style={{ stopColor: "var(--n-orb-shine)", stopOpacity: 0.8 }} />
          <stop offset="1" style={{ stopColor: "var(--n-orb-shine)", stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <g className={cn("origin-center [transform-box:fill-box]", state === "breathing" && "n-orb-breathe")}>
        <circle cx="13.5" cy="13.5" r="10.5" fill={`url(#${body})`} />
        <circle cx="13.5" cy="13.5" r="10.5" fill={`url(#${shine})`} />
      </g>
    </svg>
  );
}

/** the orb's own light, a soft round glow drifting with its breath. decoration only; the caller places and clips it */
export function OrbLight({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "n-orb-drift pointer-events-none absolute rounded-full opacity-90",
        "bg-[radial-gradient(closest-side,var(--n-orb-light-1),var(--n-orb-light-2)_35%,var(--n-orb-light-3)_65%,transparent)]",
        className,
      )}
    />
  );
}

/** qbrix's word at the top of the rail, in the orb's light: shown only while the orb breathes, never with an orb of its own */
export function OrbWord({ line, children }: { line: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1 rounded-2xl border border-n-orb-word-line bg-[radial-gradient(220%_260%_at_0%_0%,var(--n-orb-word-from),var(--n-orb-word-via)_45%,var(--n-orb-word-to))] px-5 py-[18px]">
      <h2 className="text-[14px] font-medium leading-[1.45] text-n-text-1">{line}</h2>
      <p className="text-[13px] leading-[1.45] text-n-text-2">{children}</p>
    </section>
  );
}
