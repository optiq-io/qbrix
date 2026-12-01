"use client";

import { useRef } from "react";
import { cn } from "@qbrix/ui/lib/utils";
import type { AutonomyLevel, ConnectionLevel } from "@/lib/api/types";
import { groupLevels, kindCaption, kindLabel, LEVEL_LABEL, LEVELS, levelWord, type StagedLevels } from "@/lib/connection/level";

export function LevelsTable({
  rows,
  staged = {},
  onStage,
  foot,
}: {
  rows: ConnectionLevel[];
  staged?: StagedLevels;
  onStage?: (kind: string, level: AutonomyLevel) => void;
  foot: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex gap-6 pb-2 n-label font-normal text-n-text-3">
        <span className="flex-1">Kind of change</span>
        <span className="w-[330px]">Level</span>
      </div>
      {groupLevels(rows).map((group) => (
        <section key={group.name} aria-label={group.name} className="flex flex-col">
          <h2 className="border-t border-n-line-2 pt-4 pb-1 n-label font-normal text-n-text-3">{group.name}</h2>
          {group.rows.map((row) => (
            <LevelRow key={row.kind} row={row} staged={staged[row.kind]} onStage={onStage} />
          ))}
        </section>
      ))}
      <div className="flex items-center gap-1.5 pt-3 n-meta text-n-text-3">{foot}</div>
    </div>
  );
}

export function DefaultDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("size-1 shrink-0 rounded-full bg-current", className)} />;
}

function LevelRow({
  row,
  staged,
  onStage,
}: {
  row: ConnectionLevel;
  staged: AutonomyLevel | undefined;
  onStage?: (kind: string, level: AutonomyLevel) => void;
}) {
  const level = staged ?? row.level;
  const label = kindLabel(row.kind);
  const caption = kindCaption(row.kind);

  return (
    <div className="flex items-center gap-6 border-b border-n-line-2 py-2 last:border-b-0">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="n-body text-n-text-1">{label}</span>
          {onStage && level !== row.default && (
            <span className={cn("n-label font-normal", staged ? "text-n-new-fg" : "text-n-text-3")}>
              default: {levelWord(row.default)}
            </span>
          )}
        </div>
        {caption && <span className="n-meta text-n-text-3">{caption}</span>}
      </div>
      {onStage ? (
        <LevelPicker
          label={label}
          value={level}
          fallback={row.default}
          staged={staged !== undefined}
          onChange={(next) => onStage(row.kind, next)}
        />
      ) : (
        <div className="flex w-[330px] items-baseline gap-2">
          <span className="n-body text-n-text-1">{LEVEL_LABEL[level]}</span>
          <span className="n-meta text-n-text-3">
            {level === row.default ? "default" : `default: ${levelWord(row.default)}`}
          </span>
        </div>
      )}
    </div>
  );
}

function LevelPicker({
  label,
  value,
  fallback,
  staged,
  onChange,
}: {
  label: string;
  value: AutonomyLevel;
  fallback: AutonomyLevel;
  staged: boolean;
  onChange: (level: AutonomyLevel) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: React.KeyboardEvent, at: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (at + step + LEVELS.length) % LEVELS.length;
    onChange(LEVELS[next]);
    groupRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className="flex w-[330px] shrink-0 gap-0.5 rounded-n-control bg-n-fill-1 p-0.5"
    >
      {LEVELS.map((option, at) => {
        const checked = option === value;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option)}
            onKeyDown={(e) => onKeyDown(e, at)}
            className={cn(
              "flex h-6 flex-1 items-center justify-center gap-[5px] rounded-[4px] border n-meta transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-n-ink",
              checked
                ? staged
                  ? "border-n-new-fg bg-n-new-bg font-medium text-n-new-fg"
                  : "border-n-line bg-n-surface font-medium text-n-text-1"
                : "border-transparent text-n-text-3 hover:text-n-text-1",
            )}
          >
            {LEVEL_LABEL[option]}
            {option === fallback && (
              <>
                <DefaultDot />
                <span className="sr-only">, the default</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
