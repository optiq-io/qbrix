"use client";

import { useQuery } from "@tanstack/react-query";
import { ContextList } from "@/components/next/context/context-list";
import { EngineMenu } from "@/components/next/engine/engine-menu";
import { engines } from "@/lib/api/engines";
import { queryKeys } from "@/lib/api/query-keys";
import type { ContextRow, ContextRowErrors } from "@/lib/loop/context";
import { engineLabel, parseSpec, resolvedVersion, versionLine } from "@/lib/loop/engine";
import { Section } from "./section";

const HINT = "Your app sends these with select once it's wired. A declared property that doesn't arrive is learned as its default.";

/** a new loop's engine, the default until another is chosen, and the context it learns from */
export function EngineContextSection({
  engine,
  context,
  errors,
  error,
  newRowId,
  onEngine,
  onContext,
}: {
  engine: string | null;
  context: ContextRow[];
  errors: Record<string, ContextRowErrors> | undefined;
  /** the server's refusal of the context as a whole */
  error: string | undefined;
  newRowId: () => string;
  onEngine: (engine: string | null) => void;
  onContext: (rows: ContextRow[]) => void;
}) {
  const catalog = useQuery({ queryKey: queryKeys.engines.all, queryFn: engines.list, staleTime: Infinity });
  const fallback = catalog.data?.find((candidate) => candidate.default) ?? catalog.data?.[0];
  const spec = engine ?? (fallback ? `${fallback.name}:${fallback.latest.split(".")[0]}` : null);
  const chosen = catalog.data?.find((candidate) => candidate.name === (spec ? parseSpec(spec).name : ""));
  const version = spec ? resolvedVersion(spec, catalog.data) : undefined;
  const learnsFromContext = chosen?.needs_context ?? false;

  return (
    <Section title="Engine and context" note="engines have no settings">
      <div className="flex flex-wrap items-center gap-2">
        <span className="n-meta w-16 text-n-text-3">Engine</span>
        {catalog.data && spec && version ? (
          <>
            <EngineMenu
              engines={catalog.data}
              value={spec}
              version={version}
              stayOn={chosen?.versions ?? []}
              hasContext={context.length > 0}
              onChange={(choice) => onEngine(engine === null && choice.engine === spec ? null : choice.engine)}
              onDeclare={() => onContext([...context, { id: newRowId(), name: "", type: null, values: [], min: "", max: "" }])}
            />
            <span className="n-meta text-n-text-3">
              {versionLine(spec, version)}
              {chosen ? ` · learns from ${chosen.learns_from}` : ""}
            </span>
          </>
        ) : (
          <span className="n-meta text-n-text-3">
            {catalog.isError ? "Couldn't load the engines." : spec ? engineLabel(spec) : "Loading engines…"}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="n-meta w-16 text-n-text-3">Context</span>
          <span className="n-meta text-n-text-2">
            What the engine learns from.{learnsFromContext ? ` ${chosen?.title} needs at least one.` : ""}
          </span>
          <span className="n-meta ml-auto text-n-text-3">nothing sent with select yet</span>
        </div>
        <ContextList
          rows={context}
          declared={null}
          read={null}
          errors={errors}
          addLabel="Add property"
          newRowId={newRowId}
          onChange={onContext}
        />
        {error && <p className="n-label font-normal text-n-no-fg">{error}</p>}
      </div>
      <p className="n-meta text-n-text-3">{HINT}</p>
    </Section>
  );
}
