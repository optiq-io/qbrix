"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@qbrix/ui/next/button";
import { StagedTag } from "@qbrix/ui/next/staged";
import { Section } from "@/components/next/loop-form/section";
import { ContextList } from "@/components/next/context/context-list";
import { ContextPill } from "@/components/next/context/context-pill";
import { EngineMenu, type EngineChoice } from "@/components/next/engine/engine-menu";
import { engines } from "@/lib/api/engines";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { Loop, LoopContextRead } from "@/lib/api/types";
import { rowsOf, sameSchema, schemaOf, type ContextRow } from "@/lib/loop/context";
import { refusalPart, refusalText, type StagedEdit } from "@/lib/loop/edits";
import { engineLabel, isVersionSwitch, parseSpec, resolvedVersion, versionLine } from "@/lib/loop/engine";
import { useStagedEdits, type EditsCheck } from "./staged-edits";

const HINT =
  "Your app sends these with select. A declared property that doesn't arrive, or arrives as another type, is learned as its default.";
const FOOT = "Another engine starts a new cycle. The version keeps what was learned.";

function find<K extends StagedEdit["kind"]>(edits: StagedEdit[], kind: K) {
  return edits.find((edit): edit is Extract<StagedEdit, { kind: K }> => edit.kind === kind);
}

/** the spec a loop runs: its cycle's, or on a draft the loop's own, named down to its major */
function currentSpec(loop: Loop, version: string | undefined): string {
  if (loop.cycle) return loop.cycle.engine;
  const spec = parseSpec(loop.engine);
  return spec.major === null && version ? `${spec.name}:${version.split(".")[0]}` : loop.engine;
}

function arrivalOf(name: string, read: LoopContextRead | undefined) {
  if (!read) return "unknown" as const;
  const property = read.properties.find((candidate) => candidate.name === name);
  const arrived = property?.arrived ?? read.undeclared.find((candidate) => candidate.name === name)?.arrived ?? 0;
  return arrived > 0 ? ("arrived" as const) : ("not arriving" as const);
}

export function EngineContext({ loop, check, editable }: { loop: Loop; check: EditsCheck; editable: boolean }) {
  const { edits, stage, unstage, newRowId } = useStagedEdits();
  const [open, setOpen] = useState(false);
  const catalog = useQuery({ queryKey: queryKeys.engines.all, queryFn: engines.list, staleTime: Infinity, enabled: editable });
  const launched = loop.state !== "draft";
  const read = useQuery({
    queryKey: queryKeys.loops.context(loop.key),
    queryFn: () => loops.context(loop.key),
    enabled: launched,
  });

  const runs = loop.cycle?.engine_version ?? resolvedVersion(loop.engine, catalog.data);
  const current = currentSpec(loop, runs);
  const stagedEngine = find(edits, "engine");
  const engine = stagedEngine?.engine ?? current;
  const version = stagedEngine?.version ?? runs ?? "";

  const stagedContext = find(edits, "context");
  const rows = useMemo(() => stagedContext?.rows ?? rowsOf(loop.context), [stagedContext, loop.context]);
  const built = useMemo(() => schemaOf(rows), [rows]);
  const refusal = check.refusal && refusalPart(check.refusal) === "context" ? check.refusal : undefined;
  const undeclared = (read.data?.undeclared ?? []).filter((sent) => !rows.some((row) => row.name === sent.name));

  const chooseEngine = ({ engine: next, version: nextVersion }: EngineChoice) => {
    if (next === current) unstage("engine");
    else stage({ kind: "engine", engine: next, version: nextVersion });
  };
  const changeContext = (next: ContextRow[]) => {
    const declared = schemaOf(next);
    if (!declared.errors && sameSchema(declared.context, loop.context)) unstage("context");
    else stage({ kind: "context", rows: next });
  };

  const switching = stagedEngine && loop.cycle && isVersionSwitch(loop.cycle, stagedEngine.engine);
  const stayOn = loop.cycle && parseSpec(engine).name === parseSpec(loop.cycle.engine).name ? [loop.cycle.engine_version] : [];

  return (
    <Section title="Engine and context">
      {refusal && (
        <p role="alert" className="n-meta rounded-n-panel bg-n-part-bg px-4 py-3 text-n-text-1">
          <span className="font-medium text-n-part-fg">Refused: </span>
          {refusalText(refusal)}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="n-meta w-16 text-n-text-3">Engine</span>
          {editable && catalog.data ? (
            <EngineMenu
              engines={catalog.data}
              value={engine}
              version={version}
              stayOn={stayOn}
              hasContext={rows.length > 0}
              foot={launched ? FOOT : undefined}
              onChange={chooseEngine}
              onDeclare={() => setOpen(true)}
            />
          ) : (
            <span className="n-body rounded-n-chip bg-n-fill-2 px-2 py-0.5 text-n-text-1">{engineLabel(engine, version)}</span>
          )}
          {stagedEngine ? (
            <>
              <span className="n-meta text-n-new-fg">
                {switching
                  ? `${versionLine(engine, version)} · was ${versionLine(current, runs ?? "")}`
                  : `was ${engineLabel(current, runs)}`}
              </span>
              <StagedTag />
            </>
          ) : (
            runs && <span className="n-meta text-n-text-3">{versionLine(engine, runs)}</span>
          )}
        </div>
        {switching && (
          <p className="n-meta pl-[72px] text-n-text-3">
            The version keeps everything the loop learned. It applies now and can be undone.
          </p>
        )}
        {catalog.isError && <p className="n-meta pl-[72px] text-n-no-fg">Couldn&rsquo;t load the engines.</p>}
      </div>

      {open && editable ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="n-meta w-16 text-n-text-3">Context</span>
            <span className="n-meta text-n-text-2">Tick what the engine learns from</span>
            <span className="n-meta ml-auto text-n-text-3">
              {launched ? "sent with select · last 24 hours" : "nothing sent with select yet"}
            </span>
            <Button variant="quiet" size="sm" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
          <ContextList
            rows={rows}
            declared={loop.context}
            read={launched ? read.data : null}
            errors={built.errors}
            addLabel="Declare one the app doesn't send yet"
            prompt={`or ask your agent: "declare plan on ${loop.key}"`}
            newRowId={newRowId}
            onChange={changeContext}
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="n-meta w-16 text-n-text-3">Context</span>
            {rows.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {rows.map((row) => (
                  <ContextPill key={row.id} name={row.name || "unnamed"} arrival={arrivalOf(row.name, read.data)} />
                ))}
              </span>
            ) : (
              <span className="n-body text-n-text-2">None. The engine learns the same for every request.</span>
            )}
            {stagedContext && <StagedTag />}
            {editable && (
              <Button variant="quiet" size="sm" className="ml-auto" onClick={() => setOpen(true)}>
                {rows.length > 0 ? "Edit" : "Declare"}
              </Button>
            )}
          </div>
          {undeclared.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-16" />
              <span className="n-meta text-n-text-3">Sent, not declared</span>
              {undeclared.map((sent) => (
                <ContextPill key={sent.name} name={sent.name} arrival="sent" />
              ))}
            </div>
          )}
          {built.errors && <p className="n-meta pl-[72px] text-n-no-fg">Some properties need a type or values. Edit them to finish.</p>}
        </>
      )}

      <p className="n-meta text-n-text-3">{HINT}</p>
      {rows.length === 0 && !open && (
        <p className="n-meta text-n-text-3">or ask your agent: &ldquo;which properties should {loop.key} learn from?&rdquo;</p>
      )}
    </Section>
  );
}
