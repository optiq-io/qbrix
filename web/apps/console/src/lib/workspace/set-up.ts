import { routes } from "../../config/routes";
import { connectClientHref } from "../../components/settings/section";

export type SetUpKey = "connection" | "webhook" | "github" | "loop";

export type SetUpStep = { key: SetUpKey; label: string; optional: boolean; done: boolean };

export type SetUp = {
  steps: SetUpStep[];
  done: number;
  /** the first required step still open, with where it is done and what to say */
  next: { key: SetUpKey; line: string; href: string };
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

function nextLine(key: Exclude<SetUpKey, "github">, admin: boolean): { line: string; href: string } {
  switch (key) {
    case "connection":
      return {
        line: "Next, connect your client, so your agent can draft and change loops for you.",
        href: connectClientHref,
      };
    case "webhook":
      return {
        line: admin
          ? "Next, add the alerts webhook, so qbrix can reach you when something's off."
          : "Next, ask an admin to add the alerts webhook, so qbrix can reach you when something's off.",
        href: routes.workspaceSettings("alerts"),
      };
    case "loop":
      return { line: "Next, start your first loop, by your agent or by hand.", href: routes.newLoop };
  }
}

/** the card shows until the required steps are done; GitHub counts once it is connected and never holds it back */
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
    next: { key: open.key, ...nextLine(open.key, reads.admin) },
  };
}
