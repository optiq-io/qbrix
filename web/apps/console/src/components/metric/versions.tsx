import { RailLine, TimeRail, type RailEntry } from "@qbrix/ui/components/time-rail";
import { cn } from "@qbrix/ui/lib/utils";
import type { VersionEntry } from "@/lib/metric/page";
import { Part } from "./part";
import { SemanticText } from "./semantic-text";

function railEntry(entry: VersionEntry): RailEntry {
  return { key: entry.key, kind: entry.kind === "tick" ? "tick" : "began", state: entry.current ? "live" : "sealed" };
}

export function Versions({ entries }: { entries: VersionEntry[] }) {
  return (
    <Part title="Versions" note="each decision is sealed by the version it started under">
      <TimeRail entries={entries.map(railEntry)} className="-ml-16">
        <ol className="flex flex-col gap-5">
          {entries.map((entry) => (
            <li key={entry.key} className="flex flex-col gap-1">
              <RailLine entry={entry.key} className="n-body flex flex-wrap items-baseline gap-x-2">
                <span className={cn(entry.kind === "version" ? "font-medium text-n-text-1" : "text-n-text-2")}>{entry.title}</span>
                <span className="n-meta text-n-text-3">{entry.meta}</span>
              </RailLine>
              {entry.lines.map((line) => (
                <p key={line} className="n-meta text-n-text-2">
                  <SemanticText text={line} />
                </p>
              ))}
              {entry.reason && (
                <p className="n-meta text-n-text-3">
                  “<SemanticText text={entry.reason} />”
                </p>
              )}
            </li>
          ))}
        </ol>
      </TimeRail>
    </Part>
  );
}
