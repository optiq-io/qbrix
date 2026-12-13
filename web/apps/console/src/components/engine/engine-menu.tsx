"use client";

import { Check, ChevronDown } from "lucide-react";
import { usePopover } from "@qbrix/ui/components/popover";
import { PANEL } from "@qbrix/ui/components/overlay";
import { cn } from "@qbrix/ui/lib/utils";
import type { Engine } from "@/lib/api/types";
import { engineLabel, parseSpec } from "@/lib/loop/engine";

const ITEM = "flex w-full flex-col gap-0.5 rounded-n-chip px-2.5 py-2 text-left outline-none";

export type EngineChoice = { engine: string; version: string };

/** the engines, then the versions of the chosen one: following its major, or staying on a minor */
export function EngineMenu({
  engines,
  value,
  version,
  stayOn,
  hasContext,
  foot,
  onChange,
  onDeclare,
}: {
  engines: Engine[];
  /** the spec chosen: "spinoza:1" follows the major, "spinoza:1.3" stays on that minor */
  value: string;
  /** the version the spec runs */
  version: string;
  /** the minors that can be stayed on: the one a running cycle runs, or every shipped one on a new loop */
  stayOn: string[];
  /** whether a context is declared, which an engine that learns from context needs */
  hasContext: boolean;
  foot?: string;
  onChange: (choice: EngineChoice) => void;
  /** opens the context, for an engine that needs one */
  onDeclare: () => void;
}) {
  const { open, setOpen, close, wrapperRef, triggerRef, contentRef, onContentKeyDown, onTriggerKeyDown } =
    usePopover("menuitem");
  const spec = parseSpec(value);
  const chosen = engines.find((engine) => engine.name === spec.name);
  const major = spec.major ?? Number(version.split(".")[0]);
  const choose = (choice: EngineChoice) => {
    close();
    onChange(choice);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Engine: ${engineLabel(value, version)}`}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={onTriggerKeyDown}
        className="n-body flex items-center gap-1 rounded-n-chip bg-n-fill-2 py-0.5 pl-2 pr-1 text-n-text-1 outline-none hover:bg-n-line-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
      >
        {engineLabel(value, version)}
        <ChevronDown size={13} className="text-n-text-3" />
      </button>

      {open && (
        <div
          ref={contentRef}
          role="menu"
          aria-label="Engine"
          onKeyDown={onContentKeyDown}
          className={cn(PANEL, "absolute left-0 top-[calc(100%+4px)] z-30 flex w-[440px] flex-col p-1 shadow-[0_8px_24px_#0000001f]")}
        >
          {engines.map((engine) => {
            const refused = engine.needs_context && !hasContext;
            const checked = engine.name === spec.name;
            return (
              <div key={engine.name} className={cn("rounded-n-chip", refused && "bg-n-fill-1")}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  aria-disabled={refused || undefined}
                  tabIndex={-1}
                  onClick={() => {
                    if (refused) return;
                    if (checked) return close();
                    choose({ engine: `${engine.name}:${engine.latest.split(".")[0]}`, version: engine.latest });
                  }}
                  className={cn(ITEM, refused ? "cursor-default" : "hover:bg-n-fill-1 focus:bg-n-fill-1")}
                >
                  <span className="flex w-full items-center gap-1.5">
                    <span className={cn("n-body", refused ? "text-n-text-3" : "text-n-text-1")}>{engine.title}</span>
                    <span className="n-meta text-n-text-3">{engine.latest}</span>
                    {engine.default && <span className="n-label font-normal text-n-text-3">default</span>}
                    {checked && <Check size={14} className="ml-auto text-n-text-1" />}
                  </span>
                  <span className={cn("n-meta", refused ? "text-n-text-3" : "text-n-text-2")}>{engine.suits}</span>
                </button>
                {refused && (
                  <p className="n-meta flex items-center gap-1.5 px-2.5 pb-2 text-n-text-2">
                    Needs a context.
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      onClick={() => {
                        close();
                        onDeclare();
                      }}
                      className="rounded-n-chip text-n-text-1 underline-offset-2 outline-none hover:underline focus:underline"
                    >
                      Declare it first →
                    </button>
                  </p>
                )}
              </div>
            );
          })}

          {chosen && stayOn.length > 0 && (
            <>
              <div className="my-1 h-px bg-n-line-2" />
              <p className="n-label px-2.5 pb-0.5 pt-1 font-normal text-n-text-3">Version</p>
              <VersionItem
                label={`Follow ${chosen.title} ${major}`}
                caption={`the newest ${major}.x this install ships`}
                checked={spec.minor === null}
                onSelect={() =>
                  choose({
                    engine: `${chosen.name}:${major}`,
                    version: chosen.versions.filter((candidate) => candidate.split(".")[0] === String(major)).at(-1) ?? version,
                  })
                }
              />
              {stayOn.map((minor) => (
                <VersionItem
                  key={minor}
                  label={`Stay on ${minor}`}
                  caption="for exact behaviour, such as an audit"
                  checked={spec.minor !== null && `${spec.major}.${spec.minor}` === minor}
                  onSelect={() => choose({ engine: `${chosen.name}:${minor}`, version: minor })}
                />
              ))}
            </>
          )}

          {foot && <p className="n-label mt-1 rounded-n-chip bg-n-fill-1 px-2.5 py-2 font-normal text-n-text-3">{foot}</p>}
        </div>
      )}
    </div>
  );
}

function VersionItem({
  label,
  caption,
  checked,
  onSelect,
}: {
  label: string;
  caption: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      onClick={onSelect}
      className="flex w-full items-center gap-2 rounded-n-chip px-2.5 py-1.5 text-left outline-none hover:bg-n-fill-1 focus:bg-n-fill-1"
    >
      <span className="n-body text-n-text-1">{label}</span>
      <span className="n-meta text-n-text-3">{caption}</span>
      {checked && <Check size={14} className="ml-auto shrink-0 text-n-text-1" />}
    </button>
  );
}
