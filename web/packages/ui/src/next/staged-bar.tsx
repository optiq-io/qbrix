import { Layers } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./button";

export function applyLabel(count: number) {
  return count === 1 ? "Apply" : "Apply all";
}

export function StagedBar({
  count,
  line,
  refused,
  onReview,
  onDiscard,
  onApply,
  label,
  action,
  applying = false,
  canEdit = true,
  className,
}: {
  count: number;
  /** what applying does, in one short line built from the kinds of change: "Starts cycle 3 · changes the delivery" */
  line: string;
  /** why nothing can apply yet; replaces the line, and Apply waits on it */
  refused?: string;
  /** replaces the count, for what isn't a change to something that exists: "New loop" */
  label?: string;
  /** replaces the apply label: "Create draft" */
  action?: string;
  /** absent where there is nothing to review: creating something new */
  onReview?: () => void;
  onDiscard: () => void;
  onApply: () => void;
  applying?: boolean;
  /** false for a person who can't make these changes: the bar is absent */
  canEdit?: boolean;
  className?: string;
}) {
  if (count === 0 || !canEdit) return null;

  return (
    <section
      aria-label="Staged changes"
      aria-busy={applying}
      className={cn("flex min-h-[46px] shrink-0 items-center gap-3 bg-n-new-bg px-6 py-2", className)}
    >
      <Layers size={14} className="shrink-0 text-n-new-fg" />
      <span className="n-body shrink-0 font-medium tabular-nums text-n-new-fg">
        {label ?? `${count} staged ${count === 1 ? "change" : "changes"}`}
      </span>
      <span aria-hidden className="h-4 w-px shrink-0 bg-n-new-fg/30" />
      <p className={cn("n-body min-w-0 flex-1", refused ? "text-n-part-fg" : "text-n-text-1")}>{refused ?? line}</p>
      {onReview && (
        <Button variant="quiet" size="sm" onClick={onReview} disabled={applying} className="text-n-text-2">
          Review
        </Button>
      )}
      <Button variant="quiet" size="sm" onClick={onDiscard} disabled={applying} className="text-n-text-2">
        Discard
      </Button>
      <Button size="sm" onClick={onApply} disabled={applying || Boolean(refused)}>
        {applying ? "Applying…" : (action ?? applyLabel(count))}
      </Button>
    </section>
  );
}
