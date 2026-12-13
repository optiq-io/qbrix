import { routes } from "../../config/routes";
import type { Loop } from "@/lib/api/types";
import { cycleActions } from "./cycle";

export type StagedAction =
  | "launch"
  | "delete"
  | "resume"
  | "start"
  | "reset"
  | "commit"
  | "reopen"
  | "pause"
  | "retire";

/** what a loop page can be asked to open from its address: a staged action, or the note composer */
export type AskedStep = StagedAction | "note";

export type LoopTab = "overview" | "brief" | "delivery" | "cycles" | "history";

type StepTab = Extract<LoopTab, "overview" | "cycles" | "history">;

export type LoopAction = { action: StagedAction; label: string };

const LABEL: Record<StagedAction, string> = {
  launch: "Launch…",
  delete: "Delete draft…",
  resume: "Resume…",
  pause: "Pause…",
  commit: "Commit…",
  reopen: "Reopen…",
  start: "Start a new cycle…",
  reset: "Reset cycle…",
  retire: "Retire…",
};

const TAB: Record<AskedStep, StepTab> = {
  launch: "overview",
  delete: "overview",
  resume: "overview",
  pause: "overview",
  commit: "overview",
  reopen: "overview",
  retire: "overview",
  start: "cycles",
  reset: "cycles",
  note: "history",
};

export const DO_PARAM = "do";

/** the actions a loop's page offers in its state, in the order the palette lists them */
export function loopActions(loop: Pick<Loop, "state" | "paused_from">): LoopAction[] {
  const cycle = cycleActions(loop).open ? (["start", "reset"] as const) : [];
  const actions: StagedAction[] =
    loop.state === "draft"
      ? ["launch", "delete"]
      : loop.state === "live"
        ? ["pause", "commit", ...cycle, "retire"]
        : loop.state === "committed"
          ? ["reopen", "pause", "retire"]
          : loop.state === "paused"
            ? ["resume", ...cycle, "retire"]
            : [];
  return actions.map((action) => ({ action, label: LABEL[action] }));
}

/** the tab whose own button opens `step`, and the only one that draws it */
export function stepTab(step: AskedStep): StepTab {
  return TAB[step];
}

/** the loop page, on the tab whose own button opens `step`, asked to open it */
export function stepHref(key: string, step: AskedStep): string {
  const tab = TAB[step];
  const page = tab === "cycles" ? routes.loopCycles(key) : tab === "history" ? routes.loopHistory(key) : routes.loop(key);
  return `${page}?${new URLSearchParams({ [DO_PARAM]: step })}`;
}

/** the step a loop page's `?do=` asks for, if this person can take it in the loop's state on this tab */
export function askedStep(
  asked: string | null,
  tab: LoopTab,
  loop: Pick<Loop, "state" | "paused_from">,
  canEdit: boolean,
): AskedStep | null {
  if (!canEdit || !asked || !Object.hasOwn(TAB, asked) || TAB[asked as AskedStep] !== tab) return null;
  if (asked === "note") return "note";
  return loopActions(loop).some((entry) => entry.action === asked) ? (asked as StagedAction) : null;
}
