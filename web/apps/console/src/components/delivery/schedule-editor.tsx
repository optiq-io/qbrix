"use client";

import { useId, useMemo } from "react";
import { format } from "date-fns";
import { Plus, X } from "lucide-react";
import { Button, IconButton } from "@qbrix/ui/components/button";
import { ALWAYS, browserTimezone, isAlways, startsOnLine, type Schedule } from "@/lib/loop/delivery";
import { RuleLine } from "./rule";
import { Token, TokenInput, type TokenTone } from "./token";

const HOURS = { start: "09:00", end: "18:00" };

/** a schedule with neither hours nor a start date is always on, and names no timezone */
function settle(schedule: Schedule): Schedule {
  return isAlways(schedule) ? ALWAYS : schedule;
}

export function ScheduleEditor({
  schedule,
  staged,
  onChange,
}: {
  schedule: Schedule;
  staged: boolean;
  onChange: (schedule: Schedule) => void;
}) {
  const zones = useId();
  const timezones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const tone: TokenTone = staged ? "staged" : "plain";
  const zone = schedule.timezone ?? browserTimezone();
  const change = (patch: Partial<Schedule>) => onChange(settle({ ...schedule, timezone: zone, ...patch }));

  const timezone = (
    <TokenInput
      label="Timezone"
      tone={tone}
      list={zones}
      value={schedule.timezone ?? ""}
      placeholder={zone}
      onChange={(event) => onChange({ ...schedule, timezone: event.target.value || null })}
    />
  );

  return (
    <div className="flex flex-col gap-2">
      {isAlways(schedule) && <RuleLine>Always</RuleLine>}
      {schedule.hours && (
        <RuleLine>
          <span>Every day from</span>
          <TokenInput
            type="time"
            label="From"
            tone={tone}
            value={schedule.hours.start}
            onChange={(event) => schedule.hours && change({ hours: { ...schedule.hours, start: event.target.value } })}
          />
          <span>until</span>
          <TokenInput
            type="time"
            label="Until"
            tone={tone}
            value={schedule.hours.end}
            onChange={(event) => schedule.hours && change({ hours: { ...schedule.hours, end: event.target.value } })}
          />
          {timezone}
          <IconButton aria-label="Remove the active hours" onClick={() => change({ hours: null })} className="size-6 text-n-text-3">
            <X size={12} />
          </IconButton>
        </RuleLine>
      )}
      {schedule.starts_on !== null && (
        <RuleLine>
          <span>Starting</span>
          <TokenInput
            type="date"
            label="Starting"
            tone={tone}
            value={schedule.starts_on}
            onChange={(event) => change({ starts_on: event.target.value || null })}
          />
          {!schedule.hours && timezone}
          <IconButton aria-label="Remove the start date" onClick={() => change({ starts_on: null })} className="size-6 text-n-text-3">
            <X size={12} />
          </IconButton>
        </RuleLine>
      )}
      {(!schedule.hours || schedule.starts_on === null) && (
        <div className="-ml-2 flex flex-wrap gap-1">
          {!schedule.hours && (
            <Button variant="quiet" size="sm" className="text-n-text-3" onClick={() => change({ hours: HOURS })}>
              <Plus size={13} />
              Set active hours
            </Button>
          )}
          {schedule.starts_on === null && (
            <Button
              variant="quiet"
              size="sm"
              className="text-n-text-3"
              onClick={() => change({ starts_on: format(new Date(), "yyyy-MM-dd") })}
            >
              <Plus size={13} />
              Set a start date
            </Button>
          )}
        </div>
      )}
      <datalist id={zones}>
        {timezones.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </div>
  );
}

export function ScheduleLine({ schedule, staged }: { schedule: Schedule; staged: boolean }) {
  const tone: TokenTone = staged ? "staged" : "plain";
  if (isAlways(schedule)) return <RuleLine>Always</RuleLine>;
  return (
    <div className="flex flex-col gap-2">
      {schedule.hours && (
        <RuleLine>
          <span>Every day from</span>
          <Token tone={tone}>{schedule.hours.start}</Token>
          <span>until</span>
          <Token tone={tone}>{schedule.hours.end}</Token>
          {schedule.timezone && <Token tone={tone}>{schedule.timezone}</Token>}
        </RuleLine>
      )}
      {schedule.starts_on && (
        <RuleLine>
          <span>Starting</span>
          <Token tone={tone}>{startsOnLine(schedule.starts_on)}</Token>
          {!schedule.hours && schedule.timezone && <Token tone={tone}>{schedule.timezone}</Token>}
        </RuleLine>
      )}
    </div>
  );
}
