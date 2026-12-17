import { routes } from "../../config/routes";
import { connectClientHref } from "../../components/settings/section";

export type SetUpKey = "connection" | "webhook" | "github" | "loop";

export type SetUpStep = { key: SetUpKey; label: string; optional: boolean; done: boolean };

export type SetUp = {
  steps: SetUpStep[];
  done: number;
  /** the first required step still open, with where it is done */
  next: { key: SetUpKey; label: string; href: string };
};

export type SetUpReads = {
  connected: boolean;
  webhook: boolean;
  github: boolean;
  loops: boolean;
  admin: boolean;
};

const STEPS: { key: SetUpKey; label: string; optional: boolean }[] = [
  { key: "connection", label: "Connect your client", optional: false },
  { key: "webhook", label: "Add the alerts webhook", optional: false },
  { key: "github", label: "Connect GitHub", optional: true },
  { key: "loop", label: "Start your first loop", optional: false },
];

function nextStep(key: Exclude<SetUpKey, "github">, admin: boolean): { label: string; href: string } {
  switch (key) {
    case "connection":
      return { label: "Next: connect your client", href: connectClientHref };
    case "webhook":
      return {
        label: admin ? "Next: add the alerts webhook" : "Next: ask an admin for the alerts webhook",
        href: routes.workspaceSettings("alerts"),
      };
    case "loop":
      return { label: "Next: start your first loop", href: routes.newLoop };
  }
}

/** the row shows until the required steps are done; GitHub counts once it is connected and never holds it back */
export function setUp(reads: SetUpReads): SetUp | null {
  const done: Record<SetUpKey, boolean> = {
    connection: reads.connected,
    webhook: reads.webhook,
    github: reads.github,
    loop: reads.loops,
  };
  const steps = STEPS.map((step) => ({ ...step, done: done[step.key] }));
  const open = steps.find((step) => !step.optional && !step.done);
  if (!open || open.key === "github") return null;
  return {
    steps,
    done: steps.filter((step) => step.done).length,
    next: { key: open.key, ...nextStep(open.key, reads.admin) },
  };
}
