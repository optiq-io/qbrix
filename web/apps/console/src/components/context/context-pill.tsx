import { StateDot } from "@qbrix/ui/components/state";
import { cn } from "@qbrix/ui/lib/utils";

/** a context property by name: declared, with whether it arrived in the last 24 hours, or sent and not declared */
export function ContextPill({
  name,
  arrival,
  className,
}: {
  name: string;
  /** arrived and not arriving mark a declared property; sent marks one the app sends that nobody declared;
      unknown is a declared property with nothing recorded yet, as on a draft */
  arrival: "arrived" | "not arriving" | "sent" | "unknown";
  className?: string;
}) {
  const missing = arrival === "not arriving";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5",
        arrival === "sent" ? "border border-n-line" : missing ? "bg-n-part-bg" : "bg-n-fill-2",
        className,
      )}
    >
      {arrival === "arrived" && <StateDot state="ok" />}
      {missing && <StateDot state="part" />}
      <span className={cn("n-mono", missing ? "text-n-part-fg" : arrival === "sent" ? "text-n-text-2" : "text-n-text-1")}>
        {name}
      </span>
      {missing && <span className="n-label font-normal text-n-part-fg">not arriving</span>}
    </span>
  );
}
