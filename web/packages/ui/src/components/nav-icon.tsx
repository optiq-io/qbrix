export type NavGlyph = "inbox" | "loops" | "metrics" | "changes" | "search";

/** the sidebar's own glyphs, drawn from the mark: rest strokes, selected fills the bowl. they draw in
    `currentColor`, so the row's text colour is the icon's */
export function NavIcon({
  glyph,
  selected = false,
  size = 16,
  className,
}: {
  glyph: NavGlyph;
  selected?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <Glyph glyph={glyph} selected={selected} />
    </svg>
  );
}

function Glyph({ glyph, selected }: { glyph: NavGlyph; selected: boolean }) {
  const bowl = selected ? "currentColor" : "none";
  switch (glyph) {
    case "inbox":
      return (
        <>
          <path d="M2.75 7.75V11.75Q2.75 13.25 4.25 13.25H13.25V7.75" />
          <circle cx="8" cy="4.25" r="1.75" fill={bowl} />
        </>
      );
    case "loops":
      return (
        <>
          {selected ? (
            <path
              d="M10.365 2.486A6 6 0 1 0 13.515 5.635A2.25 2.25 0 1 1 10.365 2.486Z"
              fill="currentColor"
              stroke="none"
            />
          ) : (
            <path d="M9.092 2.865A5.25 5.25 0 1 0 13.135 6.908" />
          )}
          <circle cx="11.712" cy="4.288" r="1.5" fill="currentColor" stroke="none" />
        </>
      );
    case "metrics":
      return (
        <>
          <path d="M5 13.25V9.5M11 13.25V6" />
          <circle cx="5" cy="7.75" r="1.75" fill={bowl} />
          <circle cx="11" cy="4.25" r="1.75" fill={bowl} />
        </>
      );
    case "changes":
      return (
        <>
          <path d="M4.25 6V8.75Q4.25 11.75 7.25 11.75H10" />
          <circle cx="4.25" cy="4.25" r="1.75" />
          <circle cx="11.75" cy="11.75" r="1.75" fill={bowl} />
        </>
      );
    case "search":
      return (
        <>
          <circle cx="7" cy="7" r="4.25" />
          <path d="M10.25 10.25L13.25 13.25" />
        </>
      );
  }
}
