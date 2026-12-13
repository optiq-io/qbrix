import { StagedTag } from "@qbrix/ui/components/staged";
import { cn } from "@qbrix/ui/lib/utils";

/** one of delivery's rules, numbered and read top to bottom; the last is what everyone else gets */
export function DeliveryRule({
  number,
  label,
  staged = false,
  last = false,
  note,
  children,
}: {
  number: number;
  label: string;
  staged?: boolean;
  last?: boolean;
  /** a hint, or what a staged value replaces: "Was: everyone." */
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-4">
      <div className="relative flex w-6 shrink-0 justify-center">
        {!last && <span aria-hidden className="absolute inset-y-0 top-6 w-px bg-n-line" />}
        <span
          aria-hidden
          className={cn(
            "n-label relative mt-3 flex size-6 items-center justify-center rounded-full",
            last ? "bg-n-ink text-n-on-ink" : staged ? "bg-n-new-bg text-n-new-fg" : "bg-n-fill-2 text-n-text-2",
          )}
        >
          {number}
        </span>
      </div>
      <section
        aria-label={label}
        className={cn(
          "mb-3 flex min-w-0 flex-1 flex-col gap-2 rounded-n-panel border px-4 py-3",
          staged ? "border-n-new-fg bg-n-fill-1" : "border-n-line bg-n-surface",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="n-label text-n-text-3">{label}</h3>
          {staged && <StagedTag />}
        </div>
        {children}
        {note && <p className={cn("n-meta", staged ? "text-n-new-fg" : "text-n-text-3")}>{note}</p>}
      </section>
    </li>
  );
}

/** a rule's sentence: words and tokens on one baseline, wrapping as one line does */
export function RuleLine({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("n-support flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-n-text-1", className)}>{children}</div>;
}
