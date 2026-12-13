import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import type { State } from "./state";

const TONE: Record<State, { box: string; ink: string }> = {
  ok: { box: "bg-n-ok-bg", ink: "text-n-ok-fg" },
  new: { box: "bg-n-new-bg", ink: "text-n-new-fg" },
  part: { box: "bg-n-part-bg", ink: "text-n-part-fg" },
  no: { box: "bg-n-no-bg", ink: "text-n-no-fg" },
};

/** one thing the page has to say before its content: its tone is the state it reports */
export function Notice({
  tone,
  icon: Icon,
  title,
  children,
  className,
}: {
  tone: State;
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const { box, ink } = TONE[tone];
  return (
    <div role="status" className={cn("flex gap-2.5 rounded-n-panel px-3 py-2.5", box, className)}>
      <Icon size={14} className={cn("mt-[3px] shrink-0", ink)} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className={cn("n-body font-medium", ink)}>{title}</p>
        {children && <div className="n-meta text-n-text-2">{children}</div>}
      </div>
    </div>
  );
}
